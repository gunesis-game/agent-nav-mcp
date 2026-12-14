import { Refusal } from './refusal.ts';
import type { TreeNode } from './tree-node.ts';
import type { TreeView } from './tree-view.ts';

/** A hierarchy of nodes with one root, where every other node has exactly one parent, or no nodes yet. Refuses anything else. */
export class Tree {
  readonly #nodes: ReadonlyMap<string, TreeNode>;

  constructor(nodes: readonly TreeNode[]) {
    this.#nodes = new Map(nodes.map((node) => [node.node.id, node]));
    if (this.#nodes.size !== nodes.length) throw new Error('Two nodes have the same id');
    // With one parent each, the only nodes that the root does not lead to are those in a circle.
    if (nodes.length > 0 && this.#below(this.#findRoot()).length !== nodes.length) throw new Error('Nodes lead to each other in a circle');
  }

  get nodes(): TreeNode[] {
    return [...this.#nodes.values()];
  }

  get(id: string): TreeNode {
    const node = this.#nodes.get(id);
    if (node === undefined) throw new Refusal(`There is no node with the id ${id}. Call index for the ids that exist.`);
    return node;
  }

  /** Returns nothing for the root. */
  parentOf(id: string): TreeNode | undefined {
    const child = this.get(id);
    return this.nodes.find((node) => this.#children(node).includes(child));
  }

  childrenOf(id: string): TreeNode[] {
    return this.#children(this.get(id));
  }

  /** Returns the nodes nearest to a node, or to the root without an id: level by level, up to a size that counts the node itself. */
  view(id: string | undefined, size: number): TreeView {
    const start = id === undefined ? this.#findRoot() : this.get(id);
    const shown = new Set([start]);
    // A set also gives the nodes that are added on the way, so this goes down one level after the other.
    for (const node of shown) {
      for (const child of this.#children(node)) {
        if (shown.size < size) shown.add(child);
      }
    }
    return this.#viewOf(start, shown);
  }

  /** Returns a tree with one more leaf, after the other children of its parent. Only the first node has no parent. */
  extend(leaf: TreeNode, parentId: string | undefined): Tree {
    if (parentId === undefined) {
      if (this.#nodes.size > 0) throw new Refusal('The tree has a root already, so a new node needs a parent. Call index for the ids that exist.');
      return new Tree([leaf]);
    }
    const parent = this.get(parentId);
    const extended = this.#leadingTo(parent, [...parent.node['leads-to'], leaf.node.id]);
    return new Tree([...this.nodes.map((node) => node === parent ? extended : node), leaf]);
  }

  /** Returns a tree where a node, with everything below it, comes after the other children of another parent. */
  move(id: string, parentId: string): Tree {
    const moved = this.get(id);
    const parent = this.get(parentId);
    if (moved === this.#findRoot()) throw new Refusal('This is the root, which has no parent.');
    if (this.#below(moved).includes(parent)) throw new Refusal('A node cannot move to itself or to a node below it.');
    return new Tree(this.nodes.map((node) => {
      const others = node.node['leads-to'].filter((child) => child !== id);
      return this.#leadingTo(node, node === parent ? [...others, id] : others);
    }));
  }

  /** Returns a tree where a node has other prose. */
  describe(id: string, prose: string): Tree {
    const described = this.get(id);
    return new Tree(this.nodes.map((node) => node === described ? { ...node, prose } : node));
  }

  /** Returns a tree without a leaf. Without its last node, the tree is empty. */
  delete(id: string): Tree {
    const deleted = this.get(id);
    if (deleted.node['leads-to'].length > 0) throw new Refusal('There are nodes below this one. Move or delete them first.');
    return new Tree(this.nodes.filter((node) => node !== deleted)
      .map((node) => this.#leadingTo(node, node.node['leads-to'].filter((child) => child !== id))));
  }

  #viewOf(node: TreeNode, shown: ReadonlySet<TreeNode>): TreeView {
    const children = this.#children(node);
    return {
      node,
      children: children.filter((child) => shown.has(child)).map((child) => this.#viewOf(child, shown)),
      hidden: children.filter((child) => !shown.has(child)).flatMap((child) => this.#below(child)).length,
    };
  }

  #leadingTo(node: TreeNode, children: readonly string[]): TreeNode {
    return { ...node, node: { ...node.node, 'leads-to': children } };
  }

  #findRoot(): TreeNode {
    const children = new Set<TreeNode>();
    for (const child of this.nodes.flatMap((node) => this.#children(node))) {
      if (children.has(child)) throw new Error(`More than one node leads to ${child.node.id}`);
      children.add(child);
    }
    const [root, ...others] = this.nodes.filter((node) => !children.has(node));
    if (root === undefined || others.length > 0) throw new Error('A tree has exactly one node that no other leads to');
    return root;
  }

  /** The node itself too. */
  #below(node: TreeNode): TreeNode[] {
    return [node, ...this.#children(node).flatMap((child) => this.#below(child))];
  }

  #children(parent: TreeNode): TreeNode[] {
    return parent.node['leads-to'].map((id) => {
      const child = this.#nodes.get(id);
      if (child === undefined) throw new Error(`Node ${parent.node.id} leads to ${id}, which does not exist`);
      return child;
    });
  }
}
