import type { TreeNode } from './tree-node.ts';

/** The markdown document of a node, and the nodes that the node leads to. */
export interface TreeDocument {
  readonly markdown: string;
  readonly children: readonly TreeNode[];
}
