import { fromJsonSchema, type CallToolResult, type McpServer } from '@modelcontextprotocol/server';
import type { Tree } from './tree.ts';
import type { TreeNode } from './tree-node.ts';

/** The tools with which an AI finds its way in the tree: a flat index to find a start, and then the tree from there down. */
export class TreeTools {
  readonly #tree: Tree;

  constructor(tree: Tree) {
    this.#tree = tree;
  }

  register(server: McpServer): void {
    const annotations = { readOnlyHint: true, openWorldHint: false };
    server.registerTool('index', {
      title: 'Index',
      description: 'Summarizes the full tree as a flat list, with the prose and the id of every node. Call this first, '
        + 'judge by the prose which node matches best, and pass its id to navigate.',
      annotations,
    }, () => this.#text(this.#tree.nodes.map(({ prose, node }) => `${prose}\nid: ${node.id}`).join('\n\n')));
    server.registerTool('navigate', {
      title: 'Navigate',
      description: 'Goes to a node of the structured tree, and returns it with the children it leads to. Each has prose '
        + 'and a JSON structure. Start with an id from index. Judge by the prose which child matches best, and call this '
        + 'again with its id to go further down. Stop as soon as you have what you need to respond to the prompt, or at '
        + 'a leaf, which leads to nothing.',
      inputSchema: fromJsonSchema<{ id: string }>({
        type: 'object',
        properties: { id: { type: 'string', description: 'The id of the node to go to, from index or from a node that leads to it.' } },
        required: ['id'],
        additionalProperties: false,
      }),
      annotations,
    }, ({ id }) => this.#navigate(id));
  }

  #navigate(id: string): CallToolResult {
    const node = this.#tree.find(id);
    if (node === undefined) {
      return { ...this.#text('There is no node with this id. Call index for the ids that exist.'), isError: true };
    }
    const children = this.#tree.children(node).map((child) => this.#describe(child));
    return this.#text([
      `You are at:\n\n${this.#describe(node)}`,
      children.length === 0 ? 'This is a leaf.' : 'It leads to:',
      ...children,
    ].join('\n\n'));
  }

  #describe({ prose, node }: TreeNode): string {
    return `${prose}\nnode: ${JSON.stringify(node, undefined, 2)}`;
  }

  #text(text: string): CallToolResult {
    return { content: [{ type: 'text', text }] };
  }
}
