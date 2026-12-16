import type { TreeNode } from './tree-node.ts';

/** A part of the tree, from one node down, or from the top. */
export interface TreeView {
  /** None for the top, whose children are the nodes without a parent. */
  readonly node: TreeNode | undefined;
  /** Those of its children that are in the view. */
  readonly children: readonly TreeView[];
  /** How many nodes are below its other children, with those children themselves. */
  readonly hidden: number;
}
