import { randomInt } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Refusal } from './refusal.ts';
import type { TreeDocument } from './tree-document.ts';
import type { TreeFolder } from './tree-folder.ts';
import type { TreeNode } from './tree-node.ts';
import type { TreeView } from './tree-view.ts';
import { Tree } from './tree.ts';

/**
 * Keeps the tree in its folder: the nodes in tree.json, and a markdown document for each. It does one thing at a time,
 * so that no change is based on a tree that another one is replacing. The root lets no other instance use the folder.
 */
export class TreeStore {
  /** In characters. An AI always reads a whole document, so this limits what one step through the tree can cost. */
  static readonly longestDocument = 2000;

  readonly #folder: TreeFolder;
  #last: Promise<unknown> = Promise.resolve();

  constructor(folder: TreeFolder) {
    this.#folder = folder;
  }

  /** Returns the nodes nearest to a node, or to the top without an id. There is nothing to view in an empty tree. */
  view(id: string | undefined, size: number): Promise<TreeView | undefined> {
    return this.#inTurn(async () => {
      const tree = await this.#readTree();
      return tree.nodes.length === 0 ? undefined : tree.view(id, size);
    });
  }

  /** Returns the document of a node, its parent, and the nodes that it leads to. */
  load(id: string): Promise<TreeDocument> {
    return this.#inTurn(async () => {
      const tree = await this.#readTree();
      return { markdown: await this.#readDocument(tree.get(id)), parent: tree.parentOf(id), children: tree.childrenOf(id) };
    });
  }

  /** Adds a leaf with its document, and returns its id. Without a parent, it is at the top. */
  extend(parentId: string | undefined, prose: string, markdown: string): Promise<string> {
    return this.#inTurn(async () => {
      this.#checkLength(markdown);
      const before = await this.#readTree();
      const id = this.#createId(before);
      const leaf: TreeNode = { prose, node: { id, filepath: `${id}.md`, 'leads-to': [] } };
      const tree = before.extend(leaf, parentId);
      // The document comes first: after a sudden stop, there may be one without a node, but no node without one.
      await this.#write(leaf.node.filepath, markdown);
      await this.#writeTree(tree);
      return id;
    });
  }

  /** Replaces the prose of a node, its document, or both. */
  write(id: string, prose: string | undefined, markdown: string | undefined): Promise<void> {
    return this.#inTurn(async () => {
      const tree = await this.#readTree();
      const { filepath } = tree.get(id).node;
      if (markdown !== undefined) {
        this.#checkLength(markdown);
        await this.#write(filepath, markdown);
      }
      if (prose !== undefined) await this.#writeTree(tree.describe(id, prose));
    });
  }

  /** Replaces one piece of text in the document of a node. Refuses if it is not clear which piece. */
  edit(id: string, old: string, replacement: string): Promise<void> {
    return this.#inTurn(async () => {
      const node = (await this.#readTree()).get(id);
      const markdown = await this.#readDocument(node);
      const start = markdown.indexOf(old);
      if (start === -1) throw new Refusal('The old text is not in the document. Call navigate for what is in it.');
      if (start !== markdown.lastIndexOf(old)) throw new Refusal('The old text is in the document more than once. Include more of the text around it.');
      const edited = markdown.slice(0, start) + replacement + markdown.slice(start + old.length);
      if (edited.trim() === '') throw new Refusal('This would leave the document empty.');
      this.#checkLength(edited);
      await this.#write(node.node.filepath, edited);
    });
  }

  /** Gives a node, with everything below it, another parent, or puts it at the top without one. */
  move(id: string, parentId: string | undefined): Promise<void> {
    return this.#inTurn(async () => this.#writeTree((await this.#readTree()).move(id, parentId)));
  }

  /** Deletes a leaf with its document. */
  delete(id: string): Promise<void> {
    return this.#inTurn(async () => {
      const tree = await this.#readTree();
      const { filepath } = tree.get(id).node;
      // The document goes last, for the same reason that it comes first in extend.
      await this.#writeTree(tree.delete(id));
      await rm(this.#path(filepath), { force: true });
    });
  }

  #checkLength(markdown: string): void {
    if (markdown.length <= TreeStore.longestDocument) return;
    throw new Refusal(`The document would have ${markdown.length} characters, and the most is ${TreeStore.longestDocument}. `
      + 'Give each part with a subject of its own its own node below this one, and keep here what covers them all. '
      + 'Leave out only what is not needed, never what is true and needed to make it fit.');
  }

  /** Short, because an AI reads and repeats ids all the time. With the "n", no file gets a name that Windows reserves, like com1. */
  #createId(tree: Tree): string {
    const taken = new Set(tree.nodes.map((node) => node.node.id));
    let id: string;
    do id = `n${randomInt(36 ** 4).toString(36).padStart(4, '0')}`; while (taken.has(id));
    return id;
  }

  #readDocument(node: TreeNode): Promise<string> {
    return readFile(this.#path(node.node.filepath), 'utf8');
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
