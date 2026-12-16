import type { TreeFraming } from './tree-framing.ts';

/** A point in the tree: for each of its framings, prose that an AI reads to judge whether it matches, and a structure to query. */
export interface TreeNode {
  readonly node: {
    readonly id: string;
    /** The ids of its children. A leaf has none. */
    readonly 'leads-to': readonly string[];
    /** Research always, and each other framing only after the one before it. */
    readonly framing: Readonly<Partial<Record<TreeFraming, {
      readonly prose: string;
      /** The path of its markdown document, relative to the folder of the tree. None until the document is written. */
      readonly filepath?: string;
      /** Since a change reopened its complete branch, until its prose is given again: what is new can change it. */
      readonly unchecked?: true;
      /** Since its prose changed, until its document is written again to cover what the prose says now. */
      readonly outdated?: true;
    }>>>;
  };
}
