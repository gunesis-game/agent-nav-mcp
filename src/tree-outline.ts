/** A node to add, with its prose, and the nodes to add below it. */
export interface TreeOutline {
  readonly prose: string;
  readonly children?: readonly TreeOutline[];
}
