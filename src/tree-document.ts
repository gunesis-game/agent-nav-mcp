import type { TreeNode } from './tree-node.ts';

/** The markdown document of a node, and the nodes directly above and below it. */
export interface TreeDocument {
  /** None until it is written. */
  readonly markdown: string | undefined;
  /** A node at the top has none. */
  readonly parent: TreeNode | undefined;
  readonly children: readonly TreeNode[];
}
