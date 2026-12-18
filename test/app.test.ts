import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { Context } from '../config/context.ts';
import type { LogMessageQueue } from '../config/log-message-queue.ts';
import manifest from '../package.json' with { type: 'json' };
import { App } from '../src/app.ts';
import type { Incoming } from '../src/incoming.ts';
import type { TreeFolder } from '../src/tree-folder.ts';
import { TreeTools } from '../src/tree-tools.ts';
import { filesError, memoryFiles } from './memory-files.ts';

const url = new URL('http://agent-nav-mcp.localhost/');
const folder: TreeFolder = { path: await mkdtemp(join(tmpdir(), 'tree-')) };
const files = memoryFiles();
after(() => rm(folder.path, { recursive: true }));

/** What was sent with each context of the root. */
const sent = new WeakMap<Context, string | Uint8Array | undefined>();
const incoming: Incoming = { consume: async (given) => sent.has(given) ? sent.get(given) : assert.fail('not the context of the root') };
/** One instance for each folder, as the root has: it may replace an instance, but never runs two on one folder at a time. */
const apps = new Map<string, App>();

/** Gives the instance of a folder one request, or a message if there is a state. Each request gets a server of its own. */
const answer = (request: Request, state?: string | Uint8Array, place = { folder, files }): Promise<Response> => {
  const queue: LogMessageQueue = {
    enqueue: () => true,
    dequeue: () => undefined,
    onEnqueue: () => () => {},
    onDequeue: () => () => {},
  };
  const context: Context = {
    request,
    identity: { user: 'test-user', email: 'user@example.com' },
    senderApp: undefined,
    logger: { info: queue, warn: queue, error: queue },
  };
  sent.set(context, state);
  if (!apps.has(place.folder.path)) apps.set(place.folder.path, new App(incoming, place.folder, place.files));
  return apps.get(place.folder.path)!.handle(context);
};

const send = (state: string | Uint8Array): Promise<Response> => answer(new Request(url, { method: 'POST' }), state);

const overHttp = (request: Request): Promise<Response> => answer(request);

/** Like the root: only the body of the request goes to the channel, and only the status, the type and the whole body come back. */
const overChannel = async (request: Request): Promise<Response> => {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  const { status, headers, body } = await send(await request.text()).then(async (response) => ({
    status: response.status,
    headers: response.headers,
    body: await response.text(),
  }));
  return new Response(body === '' ? null : body, { status, headers: { 'content-type': headers.get('content-type') ?? '' } });
};

/** An MCP request of the 2026-07-28 protocol, as it is in the body. */
const message = (method: string, params: object): string => JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method,
  params: {
    ...params,
    _meta: {
      'io.modelcontextprotocol/protocolVersion': '2026-07-28',
      'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1.0.0' },
      'io.modelcontextprotocol/clientCapabilities': {},
    },
  },
});

for (const [way, fetch] of [['over HTTP', overHttp], ['over the channel', overChannel]] as const) {
  for (const mode of ['legacy', { pin: '2026-07-28' }] as const) {
    const protocol = mode === 'legacy' ? 'the 2025 protocol' : 'the 2026 protocol';

    test(`an MCP client connects ${way} with ${protocol}, with a server of its own for each request`, async () => {
      const client = new Client({ name: 'test', version: '1.0.0' }, { versionNegotiation: { mode } });
      const transport = new StreamableHTTPClientTransport(url, { fetch: (input, init) => fetch(new Request(input, init)) });

      await client.connect(transport);
      try {
        const server = client.getServerVersion();
        assert.equal(server?.name, manifest.name);
        assert.equal(server?.version, manifest.version);
        assert.equal(client.getInstructions(), TreeTools.instructions);
        assert.equal(client.getNegotiatedProtocolVersion() === '2026-07-28', mode !== 'legacy');
        const { tools } = await client.listTools();
        assert.deepEqual(tools.map((tool) => tool.name), ['index', 'navigate', 'extend', 'edit', 'write', 'move', 'delete']);
        const call = async (name: string, args = {}): Promise<string> => {
          const { content: [first], isError } = await client.callTool({ name, arguments: args });
          assert.notEqual(isError, true);
          return first?.type === 'text' ? first.text : assert.fail('no text');
        };
        const parent = /^\[(.+?)\]/.exec(await call('index'))?.[1];
        const id = /^\[(.+?)\]/.exec(await call('extend', { parent, outline: { prose: { research: 'a subject' } } }))?.[1];
        assert.equal(await call('write', { id, framing: 'research', markdown: '# één\n' }), 'Done.');
        assert.equal(await call('navigate', { id, framing: 'research' }), '# één\n');
      } finally {
        await client.close();
      }
    });
  }
}

for (const [method, params, code] of [
  ['tools/call', { name: 'zoek één', arguments: {} }, -32602],
  ['prompts/get', { name: 'a prompt' }, -32601],
  ['resources/read', { uri: 'file:///a' }, -32601],
] as const) {
  test(`a message with ${method} gets past the check of the headers`, async () => {
    const response = await send(message(method, params));

    // There is no such tool, and there are no prompts or resources. A missing or wrong header gives -32020.
    assert.equal((await response.json()).error.code, code);
  });
}

test('refuses a subscription, instead of an answer that never ends', { timeout: 5000 }, async () => {
  const response = await send(message('subscriptions/listen', { notifications: { toolsListChanged: true } }));

  assert.match(await response.text(), /Subscription limit reached/);
});

for (const [what, state, status] of [
  ['text that is not JSON', '{', 400],
  ['empty text', '', 400],
  ['JSON that is not a message', 'null', 400],
  ['a method that does not fit in a header', message('a\nb', {}), 400],
  ['bytes', new TextEncoder().encode(message('server/discover', {})), 415],
] as const) {
  test(`refuses a message with ${what}`, async () => {
    assert.equal((await send(state)).status, status);
  });
}

test('refuses a request with a body that is not JSON', async () => {
  const request = new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: '{',
  });

  assert.equal((await overHttp(request)).status, 400);
});

test('a place with an empty folder has the tree of the user\'s files from its first request', async (t) => {
  const paths = [await mkdtemp(join(tmpdir(), 'tree-')), await mkdtemp(join(tmpdir(), 'tree-'))];
  t.after(() => Promise.all(paths.map((path) => rm(path, { recursive: true }))));
  const shared = memoryFiles();
  const [here, elsewhere] = paths.map((path) => ({ folder: { path }, files: shared }));
  const call = async (place: typeof here, name: string, args: object): Promise<string> => {
    const response = await answer(new Request(url, { method: 'POST' }), message('tools/call', { name, arguments: args }), place);
    return (await response.json()).result.content[0].text;
  };
  const published = shared.written('head.json');
  await call(here!, 'extend', { outline: { prose: { research: 'a subject' } } });
  await published;

  const index = await call(elsewhere!, 'index', {});

  assert.match(index, /^\[n\w+\] research: a subject/);
  assert.equal(index, await call(here!, 'index', {}));
});

for (const way of ['over HTTP', 'over the channel'] as const) {
  test(`answers with an error that says why ${way}, while the user's files are not available`, async (t) => {
    const path = await mkdtemp(join(tmpdir(), 'tree-'));
    t.after(() => rm(path, { recursive: true }));
    const place = { folder: { path }, files: memoryFiles() };
    place.files.fail = () => filesError('unavailable');
    const body = message('tools/list', {});
    const request = new Request(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body,
    });

    const response = way === 'over HTTP' ? await answer(request, undefined, place) : await answer(new Request(url, { method: 'POST' }), body, place);

    assert.equal(response.status, 503);
    assert.match((await response.json()).error.message, /not available now: try again later/);
  });
}
