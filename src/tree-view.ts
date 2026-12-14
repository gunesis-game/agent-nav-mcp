import type { TreeNode } from './tree-node.ts';

/** A part of the tree, from one node down. */
export interface TreeView {
  readonly node: TreeNode;
  /** Those of its children that are in the view. */
  readonly children: readonly TreeView[];
  /** How many nodes are below its other children, with those children themselves. */
  readonly hidden: number;
}
