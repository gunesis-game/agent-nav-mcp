/** A point in the tree: prose that an AI reads to judge whether it matches, and a structure to query. */
export interface TreeNode {
  readonly prose: string;
  readonly node: {
    readonly id: string;
    /** The path of its markdown document, relative to the folder of the tree. */
    readonly filepath: string;
    /** The ids of its children. A leaf has none. */
    readonly 'leads-to': readonly string[];
  };
  /** What is in its document. Only there once it is loaded, and never in the stored tree. */
  readonly markdown?: string;
}
