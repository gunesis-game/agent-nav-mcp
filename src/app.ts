import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import type { Context } from '../config/context.ts';
import type { HubChannel } from '../config/hub-channel.ts';
import type { StopContext } from '../config/stop-context.ts';
import manifest from '../package.json' with { type: 'json' };
import type { Incoming } from './incoming.ts';
import { MessageRequest } from './message-request.ts';
import type { TreeFiles } from './tree-files.ts';
import type { TreeFolder } from './tree-folder.ts';
import { TreeStore } from './tree-store.ts';
import { TreeSync } from './tree-sync.ts';
import { TreeTools } from './tree-tools.ts';

/**
 * Answers MCP requests, sent to the channel as messages or over HTTP to the app's own address. Each request gets a
 * server of its own, because any instance may get the next one. No request is answered before the tree is in line
 * with the user's files, and each change goes to them in the background, and at the latest before a planned stop.
 */
export class App implements HubChannel<'agent-nav-mcp'> {
  readonly #incoming: Incoming;
  readonly #messageRequest = new MessageRequest();
  readonly #treeSync: TreeSync;
  readonly #treeTools: TreeTools;

  constructor(incoming: Incoming, folder: TreeFolder, files: TreeFiles) {
    this.#incoming = incoming;
    const store = new TreeStore(folder);
    this.#treeSync = new TreeSync(store, folder, files);
    this.#treeTools = new TreeTools(store);
  }

  async handle(context: Context): Promise<Response> {
    const state = await this.#incoming.consume(context);
    try {
      await this.#treeSync.ready(context);
    } catch (error) {
      context.logger.error.enqueue(error as Error);
      return this.#unavailable((error as Error).message);
    }
    const request = state === undefined ? context.request : this.#messageRequest.create(context.request, state);
    const handler = createMcpHandler(() => this.#createServer(context), {
      onerror: (error) => void context.logger.error.enqueue(error),
      // A subscription is an answer that never ends, and a channel only passes on whole answers.
      maxSubscriptions: 0,
    });
    return handler.fetch(request);
  }

  beforeStop(context: StopContext): Promise<void> {
    return this.#treeSync.flush(context);
  }

  #createServer(context: Context): McpServer {
    const server = new McpServer({ name: manifest.name, version: manifest.version }, { instructions: TreeTools.instructions });
    this.#treeTools.register(server, context.logger, () => this.#treeSync.schedule(context));
    return server;
  }

  /** A JSON-RPC error, which a client shows, and which a channel passes on whole. */
  #unavailable(message: string): Response {
    return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32603, message } }, { status: 503 });
  }
}
