import { fromJsonSchema, type CallToolResult, type McpServer } from '@modelcontextprotocol/server';
import type { Logger } from '../config/logger.ts';
import { Refusal } from './refusal.ts';
import type { TreeNode } from './tree-node.ts';
import type { TreeStore } from './tree-store.ts';
import type { TreeView } from './tree-view.ts';

/**
 * The tools with which an AI uses the tree. To find something: an index of the nodes nearest to the root or to another
 * node, and each node with its document. To maintain it: a new node, and other prose, other markdown or another parent for
 * one that exists, or its end.
 */
export class TreeTools {
  readonly #store: TreeStore;

  constructor(store: TreeStore) {
    this.#store = store;
  }

  register(server: McpServer, logger: Logger): void {
    const defaultSize = 50;
    const reads = { readOnlyHint: true, openWorldHint: false };
    const id = { type: 'string', description: 'The id of the node.' } as const;
    const prose = { type: 'string', pattern: '\\S', description: 'What an AI reads in index to judge whether this node matches a prompt: what it covers, in natural language.' } as const;
    const markdown = { type: 'string', pattern: '\\S', description: 'The whole document.' } as const;
    server.registerTool('index', {
      title: 'Index',
      description: 'Summarizes the tree, with the [id] and the prose of each node, and every child indented below its '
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
      description: 'Returns the markdown document of a node, and after it the prose and the id of each node that it leads '
        + 'to. Start with an id from index. Judge by the markdown whether you have what you need to respond to the '
        + 'prompt. If not, call this again with the id of a node that it leads to.',
      inputSchema: fromJsonSchema<{ id: string }>({
        type: 'object',
        properties: { id },
        required: ['id'],
        additionalProperties: false,
      }),
      annotations: reads,
    }, ({ id }) => this.#answer(logger, () => this.#navigate(id)));
    server.registerTool('extend', {
      title: 'Extend',
      description: 'Adds a node with a markdown document to the tree, below its parent, and returns its id. The tree is '
        + 'only useful if every child truly belongs to its parent: its subject is a part, a kind or a detail of what the '
        + 'parent covers, and not just something similar or mentioned there. That is for you to judge. Call index first, '
        + 'also for the nodes not shown where the subject can be, and use edit or write instead if a node covers it '
        + 'already. Then go down with navigate to the most specific node that the subject belongs to, and read it before '
        + 'you choose it as the parent. If no node fits better than the root, the root is the parent.',
      inputSchema: fromJsonSchema<{ parent?: string; prose: string; markdown: string }>({
        type: 'object',
        properties: {
          parent: { type: 'string', description: 'The id of the parent. Leave it out only for the first node of an empty tree, which has to cover everything that will come below it.' },
          prose,
          markdown: { ...markdown, description: 'The whole document. Leave out a list of the nodes below it, because navigate adds that.' },
        },
        required: ['prose', 'markdown'],
        additionalProperties: false,
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, ({ parent, prose, markdown }) => this.#answer(logger, () => this.#store.extend(parent, prose, markdown)));
    server.registerTool('edit', {
      title: 'Edit',
      description: 'Replaces one piece of text in the markdown document of a node. Use this for a small change, and write '
        + 'for a new document. Call navigate first for the exact text.',
      inputSchema: fromJsonSchema<{ id: string; old: string; new: string }>({
        type: 'object',
        properties: {
          id,
          old: { type: 'string', minLength: 1, description: 'The exact text to replace. It has to be in the document only once.' },
          new: { type: 'string', description: 'The text that comes in its place. Empty to remove the old text.' },
        },
        required: ['id', 'old', 'new'],
        additionalProperties: false,
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    }, ({ id, old, new: replacement }) => this.#answer(logger, () => this.#change(this.#store.edit(id, old, replacement))));
    server.registerTool('write', {
      title: 'Write',
      description: 'Replaces the prose of a node, its whole markdown document, or both. What was there is lost, so call '
        + 'navigate before you replace a document. Replace the prose when it no longer says what the node covers.',
      inputSchema: fromJsonSchema<{ id: string; prose?: string; markdown?: string }>({
        type: 'object',
        properties: { id, prose, markdown },
        required: ['id'],
        minProperties: 2,
        additionalProperties: false,
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    }, ({ id, prose, markdown }) => this.#answer(logger, () => this.#change(this.#store.write(id, prose, markdown))));
    server.registerTool('move', {
      title: 'Move',
      description: 'Gives a node another parent. Everything below the node moves along. Use it when a node does not truly '
        + 'belong to its parent, by the rule in extend, or belongs to a more specific node. Read both with navigate '
        + 'first. A node cannot move below itself, and the root cannot move.',
      inputSchema: fromJsonSchema<{ id: string; parent: string }>({
        type: 'object',
        properties: { id, parent: { type: 'string', description: 'The id of the new parent.' } },
        required: ['id', 'parent'],
        additionalProperties: false,
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, ({ id, parent }) => this.#answer(logger, () => this.#change(this.#store.move(id, parent))));
    server.registerTool('delete', {
      title: 'Delete',
      description: 'Deletes a node with its document, for good. Only for a node that leads to no others: move or delete '
        + 'those first.',
      inputSchema: fromJsonSchema<{ id: string }>({
        type: 'object',
        properties: { id },
        required: ['id'],
        additionalProperties: false,
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    }, ({ id }) => this.#answer(logger, () => this.#change(this.#store.delete(id))));
  }

  async #index(id: string | undefined, size: number): Promise<string> {
    const view = await this.#store.view(id, size);
    return view === undefined ? 'The tree is empty. Call extend without a parent to add its first node.' : this.#outline(view);
  }

  #outline({ node, children, hidden }: TreeView): string {
    const own = `${this.#line(node)}${hidden === 0 ? '' : ` (not shown below this: ${hidden})`}`;
    return [own, ...children.map((child) => this.#outline(child).replace(/^(?=.)/gm, '  '))].join('\n');
  }

  /** Keeps the document apart from what comes after it, so that an AI sees exactly which text it can edit. */
  async #navigate(id: string): Promise<string[]> {
    const { markdown, children } = await this.#store.load(id);
    return children.length === 0 ? [markdown] : [markdown, ['Leads to:', ...children.map((child) => this.#line(child))].join('\n')];
  }

  #line({ prose, node }: TreeNode): string {
    return `[${node.id}] ${prose}`;
  }

  async #change(work: Promise<void>): Promise<string> {
    await work;
    return 'Done.';
  }

  /** An unexpected error goes to the log only, because it can have a full path of the computer in it. */
  async #answer(logger: Logger, work: () => Promise<string | string[]>): Promise<CallToolResult> {
    try {
      return { content: [await work()].flat().map((text) => ({ type: 'text', text })) };
    } catch (error) {
      const refused = error instanceof Refusal;
      if (!refused) logger.error.enqueue(error instanceof Error ? error : new Error(String(error)));
      return { content: [{ type: 'text', text: refused ? error.message : 'This failed. The log of the app says why.' }], isError: true };
    }
  }
}
