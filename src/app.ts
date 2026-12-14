import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import type { Context } from '../config/context.ts';
import type { HubChannel } from '../config/hub-channel.ts';
import type { Logger } from '../config/logger.ts';
import manifest from '../package.json' with { type: 'json' };
import type { Incoming } from './incoming.ts';
import { MessageRequest } from './message-request.ts';
import type { TreeFolder } from './tree-folder.ts';
import { TreeStore } from './tree-store.ts';
import { TreeTools } from './tree-tools.ts';

/**
 * Answers MCP requests, sent to the channel as messages or over HTTP to the app's own address. Each request gets a
 * server of its own, because any instance may get the next one.
 */
export class App implements HubChannel<'agent-nav-mcp'> {
  readonly #incoming: Incoming;
  readonly #messageRequest = new MessageRequest();
  readonly #treeTools: TreeTools;

  constructor(incoming: Incoming, folder: TreeFolder) {
    this.#incoming = incoming;
    this.#treeTools = new TreeTools(new TreeStore(folder));
  }

  async handle(context: Context): Promise<Response> {
    const state = await this.#incoming.consume(context);
    const request = state === undefined ? context.request : this.#messageRequest.create(context.request, state);
    const handler = createMcpHandler(() => this.#createServer(context.logger), {
      onerror: (error) => void context.logger.error.enqueue(error),
      // A subscription is an answer that never ends, and a channel only passes on whole answers.
      maxSubscriptions: 0,
    });
    return handler.fetch(request);
  }

  #createServer(logger: Logger): McpServer {
    const server = new McpServer({ name: manifest.name, version: manifest.version }, { instructions: TreeTools.instructions });
    this.#treeTools.register(server, logger);
    return server;
  }
}
