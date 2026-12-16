import type { TreeFraming } from './tree-framing.ts';
import type { TreeNode } from './tree-node.ts';

/** How far a top branch, a node at the top and everything below it, has come through the framings. */
export interface TreePhase {
  readonly top: TreeNode;
  /** The first framing that is not written across the whole branch. None when every framing is. */
  readonly framing: TreeFraming | undefined;
  /** Outline while a node lacks the prose of the framing, then write while a node lacks its document. */
  readonly step: 'outline' | 'write';
  /** The nodes that still lack what the step adds. */
  readonly remaining: number;
  /** The nodes in the branch. */
  readonly total: number;
}
