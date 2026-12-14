import type { TreeNode } from './tree-node.ts';

/** A hierarchy of nodes with one root, where every other node has exactly one parent. Refuses anything else. */
export class Tree {
  readonly #nodes: ReadonlyMap<string, TreeNode>;

  constructor(nodes: readonly TreeNode[]) {
    this.#nodes = new Map(nodes.map((node) => [node.node.id, node]));
    if (this.#nodes.size !== nodes.length) throw new Error('Two nodes have the same id');
    // With one parent each, the only nodes that the root does not lead to are those in a circle.
    if (this.#count(this.#findRoot()) !== nodes.length) throw new Error('Nodes lead to each other in a circle');
  }

  get nodes(): TreeNode[] {
    return [...this.#nodes.values()];
  }

  find(id: string): TreeNode | undefined {
    return this.#nodes.get(id);
  }

  children(parent: TreeNode): TreeNode[] {
    return parent.node['leads-to'].map((id) => {
      const child = this.#nodes.get(id);
      if (child === undefined) throw new Error(`Node ${parent.node.id} leads to ${id}, which does not exist`);
      return child;
    });
  }

  #findRoot(): TreeNode {
    const children = new Set<TreeNode>();
    for (const child of this.nodes.flatMap((node) => this.children(node))) {
      if (children.has(child)) throw new Error(`More than one node leads to ${child.node.id}`);
      children.add(child);
    }
    const [root, ...others] = this.nodes.filter((node) => !children.has(node));
    if (root === undefined || others.length > 0) throw new Error('A tree has exactly one node that no other leads to');
    return root;
  }

  #count(node: TreeNode): number {
    return this.children(node).reduce((count, child) => count + this.#count(child), 1);
  }
}
