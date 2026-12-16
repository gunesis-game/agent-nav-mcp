import { Refusal } from './refusal.ts';
import type { TreeNode } from './tree-node.ts';
import type { TreeView } from './tree-view.ts';

/**
 * A hierarchy of nodes, where every node has one parent at most. Those without one are side by side at the top, so that
 * subjects with nothing in common need no node that covers them all. Refuses anything else.
 */
export class Tree {
  readonly #nodes: ReadonlyMap<string, TreeNode>;

  constructor(nodes: readonly TreeNode[]) {
    this.#nodes = new Map(nodes.map((node) => [node.node.id, node]));
    if (this.#nodes.size !== nodes.length) throw new Error('Two nodes have the same id');
    // With one parent each, the only nodes that are not below the top are those in a circle.
    if (this.#below(undefined).length !== nodes.length) throw new Error('Nodes lead to each other in a circle');
  }

  get nodes(): TreeNode[] {
    return [...this.#nodes.values()];
  }

  get(id: string): TreeNode {
    const node = this.#nodes.get(id);
    if (node === undefined) throw new Refusal(`There is no node with the id ${id}. Call index for the ids that exist.`);
    return node;
  }

  /** Returns nothing for a node at the top. */
  parentOf(id: string): TreeNode | undefined {
    const child = this.get(id);
    return this.nodes.find((node) => this.#children(node).includes(child));
  }

  childrenOf(id: string): TreeNode[] {
    return this.#children(this.get(id));
  }

  /** Returns the nodes nearest to a node, or to the top without an id: level by level, up to a size that counts the node itself. */
  view(id: string | undefined, size: number): TreeView {
    const start = id === undefined ? undefined : this.get(id);
    const shown = new Set(start === undefined ? [] : [start]);
    // The array grows on the way, so this goes down one level after the other.
    const visited = [start];
    for (const node of visited) {
      for (const child of this.#children(node)) {
        if (shown.size < size) {
          shown.add(child);
          visited.push(child);
        }
      }
    }
    return this.#viewOf(start, shown);
  }

  /** Returns a tree with one more leaf, after the other children of its parent, or after the other nodes at the top without one. */
  extend(leaf: TreeNode, parentId: string | undefined): Tree {
    if (parentId === undefined) return new Tree([...this.nodes, leaf]);
    const parent = this.get(parentId);
    const extended = this.#leadingTo(parent, [...parent.node['leads-to'], leaf.node.id]);
    return new Tree([...this.nodes.map((node) => node === parent ? extended : node), leaf]);
  }

  /** Returns a tree where a node, with everything below it, comes after the other children of another parent, or at the top without one. */
  move(id: string, parentId: string | undefined): Tree {
    const moved = this.get(id);
    const parent = parentId === undefined ? undefined : this.get(parentId);
    if (parent !== undefined && this.#below(moved).includes(parent)) throw new Refusal('A node cannot move to itself or to a node below it.');
    const nodes = this.nodes.map((node) => {
      const children = node.node['leads-to'].filter((child) => child !== id);
      return this.#leadingTo(node, node === parent ? [...children, id] : children);
    });
    if (parent !== undefined) return new Tree(nodes);
    // The nodes at the top come in the order of all nodes, so one that moves there goes last.
    return new Tree([...nodes.filter((node) => node.node.id !== id), ...nodes.filter((node) => node.node.id === id)]);
  }

  /** Returns a tree where a node has other prose. */
  describe(id: string, prose: string): Tree {
    const described = this.get(id);
    return new Tree(this.nodes.map((node) => node === described ? { ...node, prose } : node));
  }

  /** Returns a tree where a node names the path of its document. */
  document(id: string, filepath: string): Tree {
    const documented = this.get(id);
    return new Tree(this.nodes.map((node) => node === documented ? { ...node, node: { ...node.node, filepath } } : node));
  }

  /** Returns a tree without a leaf. Without its last node, the tree is empty. */
  delete(id: string): Tree {
    const deleted = this.get(id);
    if (deleted.node['leads-to'].length > 0) throw new Refusal('There are nodes below this one. Move or delete them first.');
    return new Tree(this.nodes.filter((node) => node !== deleted)
      .map((node) => this.#leadingTo(node, node.node['leads-to'].filter((child) => child !== id))));
  }

  #viewOf(node: TreeNode | undefined, shown: ReadonlySet<TreeNode>): TreeView {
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

  /** The nodes that no other leads to, in their order. */
  #top(): TreeNode[] {
    const children = new Set<TreeNode>();
    for (const child of this.nodes.flatMap((node) => this.#children(node))) {
      if (children.has(child)) throw new Error(`More than one node leads to ${child.node.id}`);
      children.add(child);
    }
    return this.nodes.filter((node) => !children.has(node));
  }

  /** The node itself too, unless it is the top. */
  #below(node: TreeNode | undefined): TreeNode[] {
    return [...(node === undefined ? [] : [node]), ...this.#children(node).flatMap((child) => this.#below(child))];
  }

  /** Without a parent, the nodes at the top. */
  #children(parent: TreeNode | undefined): TreeNode[] {
    if (parent === undefined) return this.#top();
    return parent.node['leads-to'].map((id) => {
      const child = this.#nodes.get(id);
      if (child === undefined) throw new Error(`Node ${parent.node.id} leads to ${id}, which does not exist`);
      return child;
    });
  }
}
