import { Refusal } from './refusal.ts';
import type { TreeFraming } from './tree-framing.ts';
import type { TreeNode } from './tree-node.ts';
import type { TreeView } from './tree-view.ts';

/**
 * A hierarchy of nodes, where every node has one parent at most. Those without one are side by side at the top, so that
 * subjects with nothing in common need no node that covers them all. Refuses anything else.
 */
export class Tree {
  /** In the order in which each builds on the one before. */
  static readonly framings: readonly TreeFraming[] = ['research', 'system', 'components', 'engineering'];

  readonly #nodes: ReadonlyMap<string, TreeNode>;

  constructor(nodes: readonly TreeNode[]) {
    this.#nodes = new Map(nodes.map((node) => [node.node.id, node]));
    if (this.#nodes.size !== nodes.length) throw new Error('Two nodes have the same id');
    for (const node of nodes) this.#checkFramings(node);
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

  /** The node at the top of the branch that a node is in, which can be the node itself. */
  topOf(id: string): TreeNode {
    let top = this.get(id);
    for (let parent = this.parentOf(id); parent !== undefined; parent = this.parentOf(parent.node.id)) top = parent;
    return top;
  }

  /** A node and every node below it. */
  branchOf(id: string): TreeNode[] {
    return this.#below(this.get(id));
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

  /**
   * Returns a tree where a node has other prose for a framing, or a framing more. Prose to check is checked once it is
   * given again. If it says something else then, the document has to be written again, because what is new changed what
   * the node covers. Otherwise other prose follows its document, as after an edit.
   */
  describe(id: string, framing: TreeFraming, prose: string): Tree {
    const { unchecked, outdated, ...frame } = this.get(id).node.framing[framing] ?? { prose };
    const changed = outdated === true || (unchecked === true && frame.filepath !== undefined && frame.prose !== prose);
    return this.#frame(id, framing, { ...frame, prose, ...(changed ? { outdated: true } : {}) });
  }

  /** Returns a tree where a node names the path of its document for a framing, which is up to date with its prose. */
  document(id: string, framing: TreeFraming, filepath: string): Tree {
    const { outdated, ...frame } = this.get(id).node.framing[framing] ?? {};
    if (frame.prose === undefined) throw new Error(`Node ${id} has no ${framing} framing to document`);
    return this.#frame(id, framing, { ...frame, prose: frame.prose, filepath });
  }

  /** Returns a tree where every framing of every node in the branch below a node at the top has to be checked again. */
  reopen(topId: string): Tree {
    const branch = new Set(this.branchOf(topId));
    return new Tree(this.nodes.map((node) => !branch.has(node) ? node : {
      node: {
        ...node.node,
        framing: Object.fromEntries(Object.entries(node.node.framing).map(([each, frame]) => [each, { ...frame, unchecked: true }])),
      },
    }));
  }

  /** Returns a tree without a leaf. Without its last node, the tree is empty. */
  delete(id: string): Tree {
    const deleted = this.get(id);
    if (deleted.node['leads-to'].length > 0) throw new Refusal('There are nodes below this one. Move or delete them first.');
    return new Tree(this.nodes.filter((node) => node !== deleted)
      .map((node) => this.#leadingTo(node, node.node['leads-to'].filter((child) => child !== id))));
  }

  #frame(id: string, framing: TreeFraming, frame: NonNullable<TreeNode['node']['framing'][TreeFraming]>): Tree {
    const framed = this.get(id);
    return new Tree(this.nodes.map((node) => node === framed
      ? { node: { ...node.node, framing: { ...node.node.framing, [framing]: frame } } }
      : node));
  }

  /** Every node has research, a framing only after the one before it, and a document only after that of the one before it. */
  #checkFramings({ node: { id, framing } }: TreeNode): void {
    if (typeof framing !== 'object' || framing === null) throw new Error(`Node ${id} has no framings`);
    const unknown = Object.keys(framing).find((key) => !(Tree.framings as readonly string[]).includes(key));
    if (unknown !== undefined) throw new Error(`Node ${id} has the unknown framing ${unknown}`);
    Tree.framings.forEach((each, index) => {
      const frame = framing[each];
      if (frame === undefined) {
        if (index === 0) throw new Error(`Node ${id} has no research framing`);
        return;
      }
      if (typeof frame.prose !== 'string' || frame.prose.trim() === '') throw new Error(`Node ${id} has no prose for ${each}`);
      if (![undefined, true].includes(frame.unchecked) || ![undefined, true].includes(frame.outdated)) throw new Error(`Node ${id} has a mark for ${each} that is not true`);
      if (frame.outdated && frame.filepath === undefined) throw new Error(`Node ${id} has an outdated ${each} document that is not there`);
      const before = Tree.framings[index - 1];
      if (before === undefined) return;
      if (framing[before] === undefined) throw new Error(`Node ${id} has ${each} before ${before}`);
      if (frame.filepath !== undefined && framing[before]!.filepath === undefined) throw new Error(`Node ${id} has a ${each} document before a ${before} document`);
    });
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
