// Calls one tool of the app on the local root of the contract, for the test cycles in docs/test-plan.md:
//
//   node test/cycle.ts <data> tools               the instructions of the server and the tools, as a client gets them
//   node test/cycle.ts <data> <tool> [<json>]     calls a tool; without <json>, its arguments come from stdin
//   node test/cycle.ts <data> seed <file>         adds a tree of research documents, such as docs/reference-tree.json
//   node test/cycle.ts <data> clear               empties the tree and the log
//
// Each call starts the root on the tree in <data>, sends the request as a message on the channel of the app, and stops it
// again, so the tree is kept between calls and nothing runs in between. Every call and its answer go to <data>/calls.jsonl.
import { appendFileSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// The local root strips the types of the app with an API that Node.js still calls experimental.
process.removeAllListeners('warning');

const project = resolve(import.meta.dirname, '..');
const [data, command, argument] = process.argv.slice(2);
if (data === undefined || command === undefined) {
  console.error('Usage: node test/cycle.ts <data> tools | <tool> [<json>] | seed <file> | clear');
  process.exit(2);
}
const log = join(resolve(data), 'calls.jsonl');
const plugin = join(project, 'node_modules/.pnpm-config/@gunesis-game/pnpm-plugin-cf-infra/pnpmfile.mjs');
const { serve } = await import(pathToFileURL(plugin).href);
const root = await serve({
  projects: [project],
  port: 0,
  identity: { user: 'tester', email: 'tester@example.test' },
  dataDir: resolve(data),
  clear: command === 'clear',
  freshInstances: true,
});

/** Sends one JSON-RPC request, and gives its result, or throws the error of the protocol. */
const request = async (method: string, params: object): Promise<any> => {
  const answer = await root.send('agent-nav-mcp', JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }));
  if (answer === undefined) throw new Error('The app is not subscribed to its channel.');
  const text = await answer.text();
  // The answer is an event stream with one message, or plain JSON.
  const body = JSON.parse(text.split('\n').filter((line) => line.startsWith('data: ')).at(-1)?.slice(6) ?? text);
  if (body.error !== undefined) throw new Error(JSON.stringify(body.error));
  return body.result;
};

/** Calls a tool, and gives its text with REFUSED in front when the server refused it. */
const call = async (name: string, args: object): Promise<string> => {
  const result = await request('tools/call', { name, arguments: args });
  const text = result.content.map((part: { text: string }) => part.text).join('\n');
  appendFileSync(log, `${JSON.stringify({ time: new Date().toISOString(), tool: name, args, refused: result.isError === true, text })}\n`);
  return result.isError === true ? `REFUSED: ${text}` : text;
};

/** Adds the nodes of a file at the top, every parent before its children, with their research prose and documents. */
const seed = async (file: string): Promise<string> => {
  type Entry = { id: string; parent?: string; framing: { research: { prose: string; markdown: string } } };
  const entries: Entry[] = JSON.parse(readFileSync(file, 'utf8'));
  const outline = (entry: Entry): object => {
    const children = entries.filter((each) => each.parent === entry.id).map(outline);
    return { prose: { research: entry.framing.research.prose }, ...(children.length === 0 ? {} : { children }) };
  };
  const added = await call('extend', { outline: outline(entries[0]) });
  for (const entry of entries) {
    const line = added.split('\n').find((each) => each.includes(entry.framing.research.prose));
    const id = line?.match(/\[(\w+)\]/)?.[1] ?? fail(`No new node has the prose of ${entry.id}.`);
    const answer = await call('write', { id, framing: 'research', markdown: entry.framing.research.markdown });
    if (answer !== 'Done.') fail(answer);
  }
  return call('index', { framing: 'research' });
};

const fail = (message: string): never => {
  throw new Error(message);
};

try {
  if (command === 'clear') {
    rmSync(log, { force: true });
    console.log('Cleared.');
  } else if (command === 'tools') {
    const { instructions } = await request('initialize', {
      protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'cycle', version: '1' },
    });
    const { tools } = await request('tools/list', {});
    console.log(`Instructions of the server:\n${instructions}\n`);
    for (const { name, description, inputSchema } of tools) console.log(`Tool ${name}: ${description}\nInput: ${JSON.stringify(inputSchema)}\n`);
  } else if (command === 'seed') {
    console.log(await seed(argument ?? fail('Give the file to seed.')));
  } else {
    console.log(await call(command, JSON.parse(argument ?? readFileSync(0, 'utf8'))));
  }
} finally {
  await root.close();
}
