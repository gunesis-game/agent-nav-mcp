import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { Context } from '../config/context.ts';
import type { LogMessageQueue } from '../config/log-message-queue.ts';
import manifest from '../package.json' with { type: 'json' };
import { App } from '../src/app.ts';

const url = new URL('http://agent-nav-mcp.localhost/');

const contextFor = (request: Request): Context => {
  const queue: LogMessageQueue = {
    enqueue: () => true,
    dequeue: () => undefined,
    onEnqueue: () => () => {},
    onDequeue: () => () => {},
  };
  return {
    request,
    identity: { user: 'test-user', email: 'user@example.com' },
    senderApp: undefined,
    logger: { info: queue, warn: queue, error: queue },
  };
};

test('an MCP client connects, while every request goes to another instance', async () => {
  const client = new Client({ name: 'test', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(url, {
    fetch: (input, init) => new App().handle(contextFor(new Request(input, init))),
  });

  await client.connect(transport);
  try {
    const server = client.getServerVersion();
    assert.equal(server?.name, manifest.name);
    assert.equal(server?.version, manifest.version);
    await client.ping();
  } finally {
    await client.close();
  }
});

test('refuses a body that is not JSON', async () => {
  const request = new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: '{',
  });

  const response = await new App().handle(contextFor(request));

  assert.equal(response.status, 400);
});
