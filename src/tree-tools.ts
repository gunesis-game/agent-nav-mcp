import { fromJsonSchema, type CallToolResult, type McpServer } from '@modelcontextprotocol/server';
import type { Logger } from '../config/logger.ts';
import { Refusal } from './refusal.ts';
import type { TreeStore } from './tree-store.ts';

/**
 * The tools with which an AI uses the tree. To find something: a flat index for a start, and then the tree from there
 * down. To maintain it: a new node, and other markdown or another parent for one that exists.
 */
export class TreeTools {
  readonly #store: TreeStore;

  constructor(store: TreeStore) {
    this.#store = store;
  }

  register(server: McpServer, logger: Logger): void {
    const reads = { readOnlyHint: true, openWorldHint: false };
    server.registerTool('index', {
      title: 'Index',
      description: 'Summarizes the full tree as a flat list, with the prose and the id of every node. Call this first, '
        + 'judge by the prose which node matches best, and pass its id to navigate.',
      annotations: reads,
    }, () => this.#answer(logger, () => this.#index()));
    server.registerTool('navigate', {
      title: 'Navigate',
      description: 'Returns one node of the structured tree, as JSON: its prose, its id, the filepath of its document, the '
        + 'ids it leads to, and the markdown of the document. Start with an id from index. Judge by the markdown '
        + 'whether you have what you need to respond to the prompt. If not, call this again with an id from leads-to '
        + 'to go further down. A node that leads to nothing is a leaf.',
      inputSchema: fromJsonSchema<{ id: string }>({
        type: 'object',
        properties: { id: { type: 'string', description: 'The id of the node to go to, from index or from the leads-to of a node.' } },
        required: ['id'],
        additionalProperties: false,
      }),
      annotations: reads,
    }, ({ id }) => this.#answer(logger, async () => this.#json(await this.#store.load(id))));
    server.registerTool('extend', {
      title: 'Extend',
      description: 'Adds a node with a markdown document to the tree, below its parent, and returns it without the '
        + 'markdown. The tree is only useful if every child truly belongs to its parent: its subject is a part, a kind '
        + 'or a detail of what the parent covers, and not just something similar or mentioned there. That is for you to '
        + 'judge. Call index first, and use write instead if a node covers the subject already. Then go down with '
        + 'navigate to the most specific node that the subject belongs to, and read it before you choose it as the '
        + 'parent. If no node fits better than the root, the root is the parent.',
      inputSchema: fromJsonSchema<{ parent?: string; prose: string; markdown: string }>({
        type: 'object',
        properties: {
          parent: { type: 'string', description: 'The id of the most specific node that this one truly belongs to. Leave it out only for the first node of an empty tree, which has to cover everything that will come below it.' },
          prose: { type: 'string', pattern: '\\S', description: 'What an AI reads in index to judge whether this node matches a prompt: what it covers, in natural language.' },
          markdown: { type: 'string', pattern: '\\S', description: 'The whole document.' },
        },
        required: ['prose', 'markdown'],
        additionalProperties: false,
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, ({ parent, prose, markdown }) => this.#answer(logger, async () => this.#json(await this.#store.extend(parent, prose, markdown))));
    server.registerTool('write', {
      title: 'Write',
      description: 'Replaces the whole markdown document of a node, and returns the node without the markdown. What was '
        + 'in the document is lost, so call navigate first, and include what has to stay.',
      inputSchema: fromJsonSchema<{ id: string; markdown: string }>({
        type: 'object',
        properties: {
          id: { type: 'string', description: 'The id of the node, from index or from the leads-to of a node.' },
          markdown: { type: 'string', pattern: '\\S', description: 'The whole new document.' },
        },
        required: ['id', 'markdown'],
        additionalProperties: false,
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    }, ({ id, markdown }) => this.#answer(logger, async () => this.#json(await this.#store.write(id, markdown))));
    server.registerTool('move', {
      title: 'Move',
      description: 'Gives a node another parent, and returns that parent. Everything below the node moves along. Use it '
        + 'when a node does not truly belong to its parent, or belongs to a more specific node. The same rule as for '
        + 'extend applies: the subject of a child is a part, a kind or a detail of what the parent covers. Read both '
        + 'with navigate first. A node cannot move below itself, and the root cannot move.',
      inputSchema: fromJsonSchema<{ id: string; parent: string }>({
        type: 'object',
        properties: {
          id: { type: 'string', description: 'The id of the node to move.' },
          parent: { type: 'string', description: 'The id of the most specific node that it truly belongs to.' },
        },
        required: ['id', 'parent'],
        additionalProperties: false,
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, ({ id, parent }) => this.#answer(logger, async () => this.#json(await this.#store.move(id, parent))));
  }

  async #index(): Promise<string> {
    const nodes = await this.#store.nodes();
    if (nodes.length === 0) return 'The tree is empty. Call extend without a parent to add its first node.';
    return nodes.map(({ prose, node }) => `${prose}\nid: ${node.id}`).join('\n\n');
  }

  #json(value: object): string {
    return JSON.stringify(value, undefined, 2);
  }

  /** An unexpected error goes to the log only, because it can have a full path of the computer in it. */
  async #answer(logger: Logger, work: () => Promise<string>): Promise<CallToolResult> {
    try {
      return { content: [{ type: 'text', text: await work() }] };
    } catch (error) {
      const refused = error instanceof Refusal;
      if (!refused) logger.error.enqueue(error instanceof Error ? error : new Error(String(error)));
      return { content: [{ type: 'text', text: refused ? error.message : 'This failed. The log of the app says why.' }], isError: true };
    }
  }
}
