import type { TreeNode } from './tree-node.ts';
import type { TreePhase } from './tree-phase.ts';

/** The markdown document of a node in one framing, the node with its framings, and the nodes directly above and below it. */
export interface TreeDocument {
  readonly node: TreeNode;
  /** None until it is written. */
  readonly markdown: string | undefined;
  /** A node at the top has none. */
  readonly parent: TreeNode | undefined;
  readonly children: readonly TreeNode[];
  /** Of the top branch that the node is in. */
  readonly phase: TreePhase;
}
