import { fromJsonSchema, type CallToolResult, type McpServer } from '@modelcontextprotocol/server';
import type { Logger } from '../config/logger.ts';
import { Refusal } from './refusal.ts';
import type { TreeStore } from './tree-store.ts';
import type { TreeView } from './tree-view.ts';

/**
 * The tools with which an AI uses the tree. To find something: an index of the nodes nearest to the root or to another
 * node, and each node with its document. To maintain it: a new node, and other markdown or another parent for one that
 * exists.
 */
export class TreeTools {
  readonly #store: TreeStore;

  constructor(store: TreeStore) {
    this.#store = store;
  }

  register(server: McpServer, logger: Logger): void {
    const defaultSize = 50;
    const reads = { readOnlyHint: true, openWorldHint: false };
    server.registerTool('index', {
      title: 'Index',
      description: 'Summarizes the tree, with the prose and the id of each node, and every child indented below its '
        + 'parent. Call this first. It shows the nodes nearest to the root, level by level, up to a size, and says '
        + 'below which nodes there are more that it does not show. Judge by the prose which node matches best, and pass '
        + 'its id to navigate. If what you look for can be among the nodes not shown, call this again with the id of '
        + 'the node that they are below, or with a larger size if you started there already.',
      inputSchema: fromJsonSchema<{ id?: string; size?: number }>({
        type: 'object',
        properties: {
          id: { type: 'string', description: 'The id of the node to start from. Leave it out to start from the root.' },
          size: { type: 'integer', minimum: 1, default: defaultSize, description: 'The most nodes to show, with the one to start from.' },
        },
        additionalProperties: false,
      }),
      annotations: reads,
    }, ({ id, size = defaultSize }) => this.#answer(logger, () => this.#index(id, size)));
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
        + 'judge. Call index first, also for the nodes not shown where the subject can be, and use write instead if a '
        + 'node covers it already. Then go down with navigate to the most specific node that the subject belongs to, '
        + 'and read it before you choose it as the parent. If no node fits better than the root, the root is the parent.',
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

  async #index(id: string | undefined, size: number): Promise<string> {
    const view = await this.#store.view(id, size);
    return view === undefined ? 'The tree is empty. Call extend without a parent to add its first node.' : this.#outline(view);
  }

  #outline({ node: { prose, node }, children, hidden }: TreeView): string {
    const own = `${prose}\nid: ${node.id}${hidden === 0 ? '' : `\nnot shown below this: ${hidden}`}`;
    return [own, ...children.map((child) => this.#outline(child).replace(/^(?=.)/gm, '  '))].join('\n\n');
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
