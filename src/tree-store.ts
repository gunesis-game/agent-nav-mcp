import { randomInt } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Refusal } from './refusal.ts';
import type { TreeDocument } from './tree-document.ts';
import type { TreeFolder } from './tree-folder.ts';
import type { TreeFraming } from './tree-framing.ts';
import type { TreeNode } from './tree-node.ts';
import type { TreeOutline } from './tree-outline.ts';
import { TreePhases } from './tree-phases.ts';
import type { TreeView } from './tree-view.ts';
import { Tree } from './tree.ts';

/**
 * Keeps the tree in its folder: the nodes in tree.json, and a markdown document for each framing of a node that has one. It does one
 * thing at a time, so that no change is based on a tree that another one is replacing. The root lets no other instance use the folder.
 */
export class TreeStore {
  /** In characters. An AI always reads a whole document, so this limits what one step through the tree can cost. */
  static readonly longestDocument = 2000;

  readonly #folder: TreeFolder;
  #last: Promise<unknown> = Promise.resolve();

  constructor(folder: TreeFolder) {
    this.#folder = folder;
  }

  /**
   * Returns the nodes nearest to a node, or to the top without an id, with the phases of their branches. There is nothing
   * to view in an empty tree.
   */
  view(id: string | undefined, size: number): Promise<{ view: TreeView; phases: TreePhases } | undefined> {
    return this.#inTurn(async () => {
      const tree = await this.#readTree();
      return tree.nodes.length === 0 ? undefined : { view: tree.view(id, size), phases: new TreePhases(tree) };
    });
  }

  /** Returns the document of a node in a framing, the node, its parent, the nodes that it leads to, and the phase of its branch. */
  load(id: string, framing: TreeFraming): Promise<TreeDocument> {
    return this.#inTurn(async () => {
      const tree = await this.#readTree();
      const node = tree.get(id);
      const { filepath } = node.node.framing[framing] ?? {};
      return {
        node,
        markdown: filepath === undefined ? undefined : await readFile(this.#path(filepath), 'utf8'),
        parent: tree.parentOf(id),
        children: tree.childrenOf(id),
        phase: new TreePhases(tree).of(id),
      };
    });
  }

  /**
   * Adds a node for the outline and one for each node below it, each with prose in every framing that all nodes of its
   * branch have and no document yet, and returns them all with the phases of their branch. Without a parent, the outline is at the top.
   */
  extend(parentId: string | undefined, outline: TreeOutline): Promise<{ view: TreeView; phases: TreePhases }> {
    return this.#inTurn(async () => {
      const added: TreeNode[] = [];
      const add = (tree: Tree, { prose, children = [] }: TreeOutline, parent: string | undefined): Tree => {
        const framing = Object.fromEntries(Object.entries(prose).map(([each, text]) => [each, { prose: text }]));
        const leaf: TreeNode = { node: { id: this.#createId(tree), 'leads-to': [], framing } };
        added.push(leaf);
        return children.reduce((below, child) => add(below, child, leaf.node.id), tree.extend(leaf, parent));
      };
      const before = this.#reopened(await this.#readTree(), [parentId]);
      new TreePhases(before).checkOutline(parentId, outline);
      const tree = add(before, outline, parentId);
      await this.#writeTree(tree);
      return { view: tree.view(added[0]!.node.id, added.length), phases: new TreePhases(tree) };
    });
  }

  /**
   * Writes the prose of a node in a framing, or its document there, never both at once: the prose of a whole branch comes
   * before any of its documents. Refuses what the phase of the branch does not allow yet.
   */
  write(id: string, framing: TreeFraming, prose: string | undefined, markdown: string | undefined): Promise<void> {
    return this.#inTurn(async () => {
      if ((prose === undefined) === (markdown === undefined)) {
        throw new Refusal('Give either prose or markdown: they are written in separate calls.');
      }
      const tree = this.#reopened(await this.#readTree(), [id]);
      const phases = new TreePhases(tree);
      if (prose !== undefined) {
        phases.checkProse(id, framing);
        await this.#writeTree(tree.describe(id, framing, prose));
        return;
      }
      phases.checkMarkdown(id, framing);
      this.#checkLength(markdown!);
      const { filepath = `${id}.${framing}.md` } = tree.get(id).node.framing[framing] ?? {};
      // The document comes first: after a sudden stop, no node names one that is not there.
      await this.#write(filepath, markdown!);
      await this.#writeTree(tree.document(id, framing, filepath));
    });
  }

  /**
   * Replaces one piece of text in the document of a node in a framing, which brings it up to date with the prose. Refuses
   * if it is not clear which piece.
   */
  edit(id: string, framing: TreeFraming, old: string, replacement: string): Promise<void> {
    return this.#inTurn(async () => {
      const tree = this.#reopened(await this.#readTree(), [id]);
      const { filepath } = tree.get(id).node.framing[framing] ?? {};
      if (filepath === undefined) throw new Refusal(`This node has no ${framing} document yet. Write it with write.`);
      new TreePhases(tree).checkMarkdown(id, framing);
      const markdown = await readFile(this.#path(filepath), 'utf8');
      const start = markdown.indexOf(old);
      if (start === -1) throw new Refusal('The old text is not in the document. Call navigate for what is in it.');
      if (start !== markdown.lastIndexOf(old)) throw new Refusal('The old text is in the document more than once. Include more of the text around it.');
      const edited = markdown.slice(0, start) + replacement + markdown.slice(start + old.length);
      if (edited.trim() === '') throw new Refusal('This would leave the document empty.');
      this.#checkLength(edited);
      await this.#write(filepath, edited);
      // Also keeps a branch that this reopened.
      await this.#writeTree(tree.document(id, framing, filepath));
    });
  }

  /** Gives a node, with everything below it, another parent, or puts it at the top without one. */
  move(id: string, parentId: string | undefined): Promise<void> {
    return this.#inTurn(async () => this.#writeTree(this.#reopened(await this.#readTree(), [id, parentId]).move(id, parentId)));
  }

  /** Deletes a leaf with its documents. */
  delete(id: string): Promise<void> {
    return this.#inTurn(async () => {
      const tree = this.#reopened(await this.#readTree(), [id]);
      const filepaths = Object.values(tree.get(id).node.framing).flatMap((frame) => frame?.filepath ?? []);
      // The documents go last, for the same reason that they come first in write.
      await this.#writeTree(tree.delete(id));
      for (const filepath of filepaths) await rm(this.#path(filepath), { force: true });
    });
  }

  /**
   * Reopens each branch with every framing written that a change is about to touch, by the id of a node in it, so that the
   * change is checked against the review that it starts. It is kept with the change, and a refused change keeps nothing.
   */
  #reopened(tree: Tree, ids: readonly (string | undefined)[]): Tree {
    return ids.reduce((each, id) => id === undefined ? each : TreePhases.reopen(each, id), tree);
  }

  #checkLength(markdown: string): void {
    if (markdown.length <= TreeStore.longestDocument) return;
    throw new Refusal(`The document would have ${markdown.length} characters, and the most is ${TreeStore.longestDocument}. `
      + 'Extend this node with a node for each part that has a subject of its own, and keep here what covers them all. '
      + 'Leave out only what is not needed, never what is true and needed to make it fit.');
  }

  /** Short, because an AI reads and repeats ids all the time. With the "n", no file gets a name that Windows reserves, like com1. */
  #createId(tree: Tree): string {
    const taken = new Set(tree.nodes.map((node) => node.node.id));
    let id: string;
    do id = `n${randomInt(36 ** 4).toString(36).padStart(4, '0')}`; while (taken.has(id));
    return id;
  }

  async #readTree(): Promise<Tree> {
    try {
      return new Tree(JSON.parse(await readFile(this.#path('tree.json'), 'utf8')));
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return new Tree([]);
      throw error;
    }
  }

  #writeTree(tree: Tree): Promise<void> {
    return this.#write('tree.json', JSON.stringify(tree.nodes, undefined, 2));
  }

  /** The file has either the old or the new content, also after a sudden stop. */
  async #write(filepath: string, content: string): Promise<void> {
    const unfinished = this.#path(`${filepath}.unfinished`);
    // With "s", a write is only done once it is on the disk. The root runs an app without access to fsync.
    await rm(unfinished, { force: true });
    await writeFile(unfinished, content, { flag: 'as' });
    await rename(unfinished, this.#path(filepath));
  }

  #path(filepath: string): string {
    return join(this.#folder.path, filepath);
  }

  #inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = this.#last.then(work);
    this.#last = result.catch(() => {});
    return result;
  }
}
