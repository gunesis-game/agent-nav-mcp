import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TreeFolder } from './tree-folder.ts';
import type { TreeNode } from './tree-node.ts';
import type { TreeView } from './tree-view.ts';
import { Tree } from './tree.ts';

/**
 * Keeps the tree in its folder: the nodes in tree.json, and a markdown document for each. It does one thing at a time,
 * so that no change is based on a tree that another one is replacing. The root lets no other instance use the folder.
 */
export class TreeStore {
  readonly #folder: TreeFolder;
  #last: Promise<unknown> = Promise.resolve();

  constructor(folder: TreeFolder) {
    this.#folder = folder;
  }

  /** Returns the nodes nearest to a node, or to the root without an id. There is nothing to view in an empty tree. */
  view(id: string | undefined, size: number): Promise<TreeView | undefined> {
    return this.#inTurn(async () => {
      const tree = await this.#readTree();
      return tree.nodes.length === 0 ? undefined : tree.view(id, size);
    });
  }

  /** Returns a node with the markdown of its document. */
  load(id: string): Promise<TreeNode> {
    return this.#inTurn(async () => {
      const node = (await this.#readTree()).get(id);
      return { ...node, markdown: await readFile(this.#path(node.node.filepath), 'utf8') };
    });
  }

  /** Adds a leaf with its document, and returns it. Only the first node has no parent. */
  extend(parentId: string | undefined, prose: string, markdown: string): Promise<TreeNode> {
    return this.#inTurn(async () => {
      const id = randomUUID();
      const leaf: TreeNode = { prose, node: { id, filepath: `${id}.md`, 'leads-to': [] } };
      const tree = (await this.#readTree()).extend(leaf, parentId);
      // The document comes first: after a sudden stop, there may be one without a node, but no node without one.
      await this.#write(leaf.node.filepath, markdown);
      await this.#writeTree(tree);
      return leaf;
    });
  }

  /** Replaces the document of a node, and returns the node. */
  write(id: string, markdown: string): Promise<TreeNode> {
    return this.#inTurn(async () => {
      const node = (await this.#readTree()).get(id);
      await this.#write(node.node.filepath, markdown);
      return node;
    });
  }

  /** Gives a node, with everything below it, another parent, and returns that parent. */
  move(id: string, parentId: string): Promise<TreeNode> {
    return this.#inTurn(async () => {
      const tree = (await this.#readTree()).move(id, parentId);
      await this.#writeTree(tree);
      return tree.get(parentId);
    });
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
