import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import type { Bootstrap } from '../config/bootstrap.ts';
import type { Context } from '../config/context.ts';
import manifest from '../package.json' with { type: 'json' };

/** Answers MCP requests over HTTP. Each request gets a server of its own, because any instance may get the next one. */
export class App implements Bootstrap {
  async handle(context: Context): Promise<Response> {
    const handler = createMcpHandler(() => new McpServer({ name: manifest.name, version: manifest.version }), {
      onerror: (error) => void context.logger.error.enqueue(error),
    });
    return handler.fetch(context.request);
  }
}
