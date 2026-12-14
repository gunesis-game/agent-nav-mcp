import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { TreeTools } from '../src/tree-tools.ts';
import { Tree } from '../src/tree.ts';

const tools = new TreeTools(new Tree([
  { prose: 'everything', node: { id: 'root', 'leads-to': ['animals', 'plants'] } },
  { prose: 'what moves', node: { id: 'animals', 'leads-to': ['cat'] } },
  { prose: 'what purrs', node: { id: 'cat', 'leads-to': [] } },
  { prose: 'what grows', node: { id: 'plants', 'leads-to': [] } },
]));

const call = async (name: string, args: Record<string, unknown> = {}) => {
  const handler = createMcpHandler(() => {
    const server = new McpServer({ name: 'test', version: '1.0.0' });
    tools.register(server);
    return server;
  });
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://test.localhost/'), {
    fetch: (input, init) => handler.fetch(new Request(input, init)),
  }));
  try {
    const { content, isError } = await client.callTool({ name, arguments: args });
    const [first] = content;
    assert.equal(first?.type, 'text');
    return { text: first.text, isError };
  } finally {
    await client.close();
  }
};

test('index gives the prose and the id of every node in a flat list, and nothing else', async () => {
  const { text } = await call('index');

  assert.equal(text, 'everything\nid: root\n\nwhat moves\nid: animals\n\nwhat purrs\nid: cat\n\nwhat grows\nid: plants');
});

test('navigate shows the structure of a node and of its children, but not of theirs', async () => {
  const { text } = await call('navigate', { id: 'root' });

  assert.match(text, /^You are at:\n\neverything\nnode: \{\n  "id": "root"/);
  assert.match(text, /It leads to:\n\nwhat moves\nnode: \{[^}]*"id": "animals"[^}]*\}\n\nwhat grows\nnode: \{/);
  assert.doesNotMatch(text, /what purrs/);
});

test('navigate starts anywhere in the tree, and says when it is at a leaf', async () => {
  assert.match((await call('navigate', { id: 'animals' })).text, /It leads to:\n\nwhat purrs/);
  assert.match((await call('navigate', { id: 'cat' })).text, /^You are at:\n\nwhat purrs\n[^]*This is a leaf\.$/);
});

for (const [what, args] of [
  ['a call without an id', {}],
  ['an id that does not exist', { id: 'dog' }],
  ['an id that is not text', { id: 1 }],
  ['another parameter', { id: 'cat', depth: 2 }],
] as const) {
  test(`navigate refuses ${what}`, async () => {
    assert.equal((await call('navigate', args)).isError, true);
  });
}
