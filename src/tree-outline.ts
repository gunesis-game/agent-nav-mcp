import type { TreeFraming } from './tree-framing.ts';

/**
 * A node to add, with its prose in each framing that all nodes of its top branch have, and the nodes to add below it. Every
 * node has research.
 */
export interface TreeOutline {
  readonly prose: { readonly research: string } & Readonly<Partial<Record<TreeFraming, string>>>;
  readonly children?: readonly TreeOutline[];
}
