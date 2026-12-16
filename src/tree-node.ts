/** A point in the tree: prose that an AI reads to judge whether it matches, and a structure to query. */
export interface TreeNode {
  readonly prose: string;
  readonly node: {
    readonly id: string;
    /** The path of its markdown document, relative to the folder of the tree. None until the document is written. */
    readonly filepath?: string;
    /** The ids of its children. A leaf has none. */
    readonly 'leads-to': readonly string[];
  };
}
