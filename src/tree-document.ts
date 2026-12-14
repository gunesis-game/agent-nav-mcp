import type { TreeNode } from './tree-node.ts';

/** The markdown document of a node, and the nodes directly above and below it. */
export interface TreeDocument {
  readonly markdown: string;
  /** The root has none. */
  readonly parent: TreeNode | undefined;
  readonly children: readonly TreeNode[];
}
