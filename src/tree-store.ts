import { randomInt } from 'node:crypto';
import { Refusal } from './refusal.ts';
import { TreeDisk } from './tree-disk.ts';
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

  /** What a document can be called, so that a tree from elsewhere names no file outside the folder, nor tree.json. */
  static readonly #filepath = /^[a-z0-9]+\.[a-z]+\.md$/;

  readonly #disk: TreeDisk;
  #last: Promise<unknown> = Promise.resolve();

  constructor(folder: TreeFolder) {
    this.#disk = new TreeDisk(folder);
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
        markdown: filepath === undefined ? undefined : await this.#document(filepath),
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
      await this.#disk.write(filepath, markdown!);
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
      const markdown = await this.#document(filepath);
      const start = markdown.indexOf(old);
      if (start === -1) throw new Refusal('The old text is not in the document. Call navigate for what is in it.');
      if (start !== markdown.lastIndexOf(old)) throw new Refusal('The old text is in the document more than once. Include more of the text around it.');
      const edited = markdown.slice(0, start) + replacement + markdown.slice(start + old.length);
      if (edited.trim() === '') throw new Refusal('This would leave the document empty.');
      this.#checkLength(edited);
      await this.#disk.write(filepath, edited);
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
      // The documents go last, for the same reason that they come first in write.
      await this.#writeTree(tree.delete(id));
      for (const filepath of this.#filepaths([tree.get(id)])) await this.#disk.remove(filepath);
    });
  }

  /** The files of the tree as they are now, by name: tree.json and each document that it names. None without a tree. */
  snapshot(): Promise<ReadonlyMap<string, string>> {
    return this.#inTurn(async () => {
      const text = await this.#disk.read('tree.json');
      if (text === undefined) return new Map();
      const files = new Map([['tree.json', text]]);
      for (const filepath of this.#filepaths(new Tree(JSON.parse(text)).nodes)) files.set(filepath, await this.#document(filepath));
      return files;
    });
  }

  /**
   * Replaces the tree and its documents with the files of a snapshot from elsewhere, after checking that they are a tree
   * and the documents that it names, no more and no less. The documents come before the tree, as in write, and those that
   * it no longer names go last. A sudden stop in between leaves the old tree, possibly with documents of the new one.
   */
  restore(files: ReadonlyMap<string, string>): Promise<void> {
    return this.#inTurn(async () => {
      const text = files.get('tree.json');
      if (text === undefined) throw new Error('The snapshot has no tree.json');
      const filepaths = this.#filepaths(new Tree(JSON.parse(text)).nodes);
      const named = new Set(['tree.json', ...filepaths]);
      const wrong = filepaths.find((filepath) => !TreeStore.#filepath.test(filepath));
      if (wrong !== undefined) throw new Error(`The tree names the document ${wrong}, which is not a name of one`);
      if (named.size !== filepaths.length + 1 || files.size !== named.size || [...files.keys()].some((name) => !named.has(name))) {
        throw new Error('The snapshot does not have exactly the documents that its tree names');
      }
      for (const filepath of filepaths) await this.#disk.write(filepath, files.get(filepath)!);
      await this.#disk.write('tree.json', text);
      for (const name of await this.#disk.names()) if (name.endsWith('.md') && !named.has(name)) await this.#disk.remove(name);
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
    const text = await this.#disk.read('tree.json');
    return new Tree(text === undefined ? [] : JSON.parse(text));
  }

  #writeTree(tree: Tree): Promise<void> {
    return this.#disk.write('tree.json', JSON.stringify(tree.nodes, undefined, 2));
  }

  async #document(filepath: string): Promise<string> {
    const markdown = await this.#disk.read(filepath);
    if (markdown === undefined) throw new Error(`The document ${filepath} is missing`);
    return markdown;
  }

  /** The documents that the nodes name. */
  #filepaths(nodes: readonly TreeNode[]): string[] {
    return nodes.flatMap((node) => Object.values(node.node.framing).flatMap((frame) => frame?.filepath ?? []));
  }

  #inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = this.#last.then(work);
    this.#last = result.catch(() => {});
    return result;
  }
}
