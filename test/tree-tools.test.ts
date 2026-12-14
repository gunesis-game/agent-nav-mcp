import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import type { LogMessageQueue } from '../config/log-message-queue.ts';
import type { Logger } from '../config/logger.ts';
import { TreeStore } from '../src/tree-store.ts';
import { TreeTools } from '../src/tree-tools.ts';

/** Gives the tools an empty folder of their own. */
const start = async (t: TestContext) => {
  const path = await mkdtemp(join(tmpdir(), 'tree-'));
  t.after(() => rm(path, { recursive: true }));
  const errors: string[] = [];
  const queue: LogMessageQueue = {
    enqueue: ({ message }) => errors.push(message) > 0,
    dequeue: () => undefined,
    onEnqueue: () => () => {},
    onDequeue: () => () => {},
  };
  const logger: Logger = { info: { ...queue, level: 'info' }, warn: { ...queue, level: 'warn' }, error: { ...queue, level: 'error' } };
  let tools = new TreeTools(new TreeStore({ path }));
  const restart = () => { tools = new TreeTools(new TreeStore({ path })); };

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const handler = createMcpHandler(() => {
      const server = new McpServer({ name: 'test', version: '1.0.0' });
      tools.register(server, logger);
      return server;
    });
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL('http://test.localhost/'), {
      fetch: (input, init) => handler.fetch(new Request(input, init)),
    }));
    try {
      const { content: [first], isError } = await client.callTool({ name, arguments: args });
      return { text: first?.type === 'text' ? first.text : assert.fail('no text'), isError: isError === true };
    } finally {
      await client.close();
    }
  };
  const extend = async (prose: string, parent?: string): Promise<string> => {
    const { text, isError } = await call('extend', { parent, prose, markdown: `# ${prose}\n` });
    assert.equal(isError, false, text);
    return JSON.parse(text).node.id;
  };
  return { path, errors, restart, call, extend };
};

test('index says how to start when the tree is empty', async (t) => {
  const { call } = await start(t);

  assert.match((await call('index')).text, /^The tree is empty\. Call extend without a parent/);
});

test('index gives the prose and the id of every node, below its parent, and nothing else', async (t) => {
  const { call, extend } = await start(t);
  const root = await extend('everything');
  const animals = await extend('what moves', root);
  const cat = await extend('what purrs', animals);

  assert.equal((await call('index')).text, `everything\nid: ${root}\n\n  what moves\n  id: ${animals}\n\n    what purrs\n    id: ${cat}`);
});

test('index shows no more nodes than the size, says where there are more, and starts from any node', async (t) => {
  const { call, extend } = await start(t);
  const root = await extend('everything');
  const animals = await extend('what moves', root);
  const cat = await extend('what purrs', animals);
  const plants = await extend('what grows', root);

  assert.equal((await call('index', { size: 1 })).text, `everything\nid: ${root}\nnot shown below this: 3`);
  assert.equal((await call('index', { size: 3 })).text,
    `everything\nid: ${root}\n\n  what moves\n  id: ${animals}\n  not shown below this: 1\n\n  what grows\n  id: ${plants}`);
  assert.equal((await call('index', { id: animals })).text, `what moves\nid: ${animals}\n\n  what purrs\n  id: ${cat}`);
});

test('index shows 50 nodes when there is no size', async (t) => {
  const { call, extend } = await start(t);
  const root = await extend('everything');
  for (let index = 0; index < 51; index++) await extend(`subject ${index}`, root);

  const { text } = await call('index');
  assert.equal(text.match(/^ *id: /gm)?.length, 50);
  assert.match(text, /^not shown below this: 2$/m);
});

test('navigate gives only the node with the id, with a relative path and its markdown, also after a restart', async (t) => {
  const { call, extend, restart } = await start(t);
  const root = await extend('everything');
  const [animals, plants] = [await extend('what moves', root), await extend('what grows', root)];
  restart();

  const first = JSON.parse((await call('navigate', { id: root })).text);
  assert.deepEqual(first, {
    prose: 'everything',
    node: { id: root, filepath: `${root}.md`, 'leads-to': [animals, plants] },
    markdown: '# everything\n',
  });
  assert.deepEqual(JSON.parse((await call('navigate', { id: first.node['leads-to'][1] })).text), {
    prose: 'what grows',
    node: { id: plants, filepath: `${plants}.md`, 'leads-to': [] },
    markdown: '# what grows\n',
  });
});

test('write replaces the document of one node, and nothing else', async (t) => {
  const { call, extend } = await start(t);
  const root = await extend('everything');
  const animals = await extend('what moves', root);
  const index = await call('index');

  assert.equal((await call('write', { id: root, markdown: 'new\n' })).isError, false);

  assert.equal(JSON.parse((await call('navigate', { id: root })).text).markdown, 'new\n');
  assert.equal(JSON.parse((await call('navigate', { id: animals })).text).markdown, '# what moves\n');
  assert.deepEqual(await call('index'), index);
});

test('move gives a node another parent, also after a restart, and returns that parent', async (t) => {
  const { call, extend, restart } = await start(t);
  const root = await extend('everything');
  const animals = await extend('what moves', root);
  const cat = await extend('what purrs', root);

  const { text } = await call('move', { id: cat, parent: animals });
  restart();

  assert.deepEqual(JSON.parse(text), { prose: 'what moves', node: { id: animals, filepath: `${animals}.md`, 'leads-to': [cat] } });
  assert.deepEqual(JSON.parse((await call('navigate', { id: root })).text).node['leads-to'], [animals]);
  assert.equal(JSON.parse((await call('navigate', { id: cat })).text).markdown, '# what purrs\n');
});

test('keeps every node that is added at the same time, and leaves no unfinished files', async (t) => {
  const { path, call, extend } = await start(t);
  const root = await extend('everything');

  const added = await Promise.all(Array.from({ length: 20 }, (_, index) => extend(`subject ${index}`, root)));

  const { node } = JSON.parse((await call('navigate', { id: root })).text);
  assert.deepEqual(node['leads-to'].toSorted(), added.toSorted());
  assert.deepEqual((await readdir(path)).toSorted(), ['tree.json', `${root}.md`, ...added.map((id) => `${id}.md`)].toSorted());
});

test('refuses what does not fit in the tree, and changes nothing', async (t) => {
  const { path, errors, call, extend } = await start(t);
  const id = await extend('everything');
  const before = await readdir(path);

  for (const [name, args] of [
    ['index', { id: 'dog' }],
    ['index', { size: 0 }],
    ['index', { size: 1.5 }],
    ['navigate', {}],
    ['navigate', { id: 'dog' }],
    ['navigate', { id: '../tree' }],
    ['navigate', { id: 1 }],
    ['navigate', { id, depth: 2 }],
    ['extend', { prose: 'a second root', markdown: 'a' }],
    ['extend', { parent: 'dog', prose: 'a', markdown: 'a' }],
    ['extend', { parent: id, prose: ' ', markdown: 'a' }],
    ['extend', { parent: id, prose: 'a', markdown: '' }],
    ['write', { id: 'dog', markdown: 'a' }],
    ['write', { id, markdown: '' }],
    ['move', { id, parent: id }],
    ['move', { id }],
  ] as const) {
    assert.equal((await call(name, args)).isError, true, `${name} ${JSON.stringify(args)}`);
  }
  assert.deepEqual(await readdir(path), before);
  assert.equal(JSON.parse((await call('navigate', { id })).text).markdown, '# everything\n');
  assert.deepEqual(errors, []);
});

test('never replaces a tree that it cannot read, and logs why without telling the AI', async (t) => {
  const { path, errors, call } = await start(t);
  await writeFile(join(path, 'tree.json'), '[{');

  for (const [name, args] of [['index', {}], ['extend', { prose: 'a', markdown: 'a' }]] as const) {
    assert.deepEqual(await call(name, args), { text: 'This failed. The log of the app says why.', isError: true });
  }
  assert.deepEqual(await readdir(path), ['tree.json']);
  assert.equal(errors.length, 2);
});

test('keeps the full path of a missing document out of the answer', async (t) => {
  const { path, errors, call, extend } = await start(t);
  const id = await extend('everything');
  await rm(join(path, `${id}.md`));

  assert.equal((await call('navigate', { id })).text, 'This failed. The log of the app says why.');
  assert.match(errors[0] ?? '', /ENOENT/);
});
