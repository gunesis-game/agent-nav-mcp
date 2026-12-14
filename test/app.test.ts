import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Context } from '../config/context.ts';
import type { LogMessageQueue } from '../config/log-message-queue.ts';
import { App } from '../src/app.ts';

test('answers 501 while nothing is defined', async () => {
  const queue: LogMessageQueue = {
    enqueue: () => true,
    dequeue: () => undefined,
    onEnqueue: () => () => {},
    onDequeue: () => () => {},
  };
  const context: Context = {
    request: new Request('http://agent-nav-mcp.localhost/'),
    identity: { user: 'test-user', email: 'user@example.com' },
    logger: { info: queue, warn: queue, error: queue },
  };

  const response = await new App().handle(context);

  assert.equal(response.status, 501);
});
