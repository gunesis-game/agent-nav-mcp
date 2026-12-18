import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import type { Context } from '../config/context.ts';
import type { LogMessageQueue } from '../config/log-message-queue.ts';
import type { StopContext } from '../config/stop-context.ts';
import { TreeStore } from '../src/tree-store.ts';
import { TreeSync } from '../src/tree-sync.ts';
import { filesError, memoryFiles, type MemoryFiles } from './memory-files.ts';

/** A context with a log of its own. */
const contextOf = (): Context & { errors: string[] } => {
  const errors: string[] = [];
  const queue: LogMessageQueue = { enqueue: (error) => errors.push(error.message) > 0, dequeue: () => undefined, onEnqueue: () => () => {}, onDequeue: () => () => {} };
  return { request: new Request('http://test.localhost/'), identity: { user: 'u', email: 'u@example.com' }, senderApp: undefined, logger: { info: queue, warn: queue, error: queue }, errors };
};

/** The context of a planned stop, with the means to end its grace period. */
const stopOf = (): StopContext & { end: () => void } => {
  const controller = new AbortController();
  const { identity, logger } = contextOf();
  return { identity, logger, gracePeriod: 10_000, signal: controller.signal, end: () => controller.abort() };
};

/** A place where the app runs, with a folder of its own and the user's files that every place shares. */
const placeOf = async (t: TestContext, files: MemoryFiles) => {
  const path = await mkdtemp(join(tmpdir(), 'sync-'));
  t.after(() => rm(path, { recursive: true }));
  const context = contextOf();
  const start = () => {
    const store = new TreeStore({ path });
    return { store, sync: new TreeSync(store, { path }, files) };
  };
  let { store, sync } = start();
  return {
    path,
    context,
    get store() { return store; },
    get sync() { return sync; },
    /** A new instance, as after a restart. */
    restart() { ({ store, sync } = start()); },
    /** Makes a change, and waits until it is published. */
    async change(work: (store: TreeStore) => Promise<unknown>) {
      await work(store);
      const published = files.written('head.json');
      sync.schedule(context);
      await published;
    },
    /** Adds a node at the top with a research document, and returns its id. */
    async add(prose: string, markdown: string): Promise<string> {
      const { view } = await store.extend(undefined, { prose: { research: prose } });
      const id = view.node!.node.id;
      await store.write(id, 'research', undefined, markdown);
      return id;
    },
    tree: async () => JSON.parse(await readFile(join(path, 'tree.json'), 'utf8')),
    names: () => readdir(path),
  };
};

/** Waits until something is true, such as a background upload that failed. */
const until = async (done: () => boolean): Promise<void> => {
  const end = Date.now() + 5000;
  while (!done()) {
    if (Date.now() > end) assert.fail('it did not happen');
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
};

const head = (files: MemoryFiles) => JSON.parse(files.texts.get('head.json')!);
const writes = (files: MemoryFiles) => files.calls.filter((call) => call.startsWith('write '));

test('uploads an existing tree to empty files in batches, and nothing again while it is unchanged', async (t) => {
  const files = memoryFiles();
  const place = await placeOf(t, files);
  for (let each = 0; each < 20; each += 1) await place.add(`subject ${each}`, `# Subject ${each}\n`);

  await place.sync.ready(place.context);

  assert.equal(Object.keys(head(files).files).length, 21);
  assert.equal(writes(files).length, 22, 'each file once, and the head');
  assert.ok(files.mostAtOnce > 1 && files.mostAtOnce <= 8, `${files.mostAtOnce} writes at once`);
  assert.equal(writes(files).at(-1), 'write head.json', 'the head comes last');
  const before = writes(files).length;
  await place.store.view(undefined, 50);
  place.sync.schedule(place.context);
  place.restart();
  await place.sync.ready(place.context);
  assert.equal(writes(files).length, before);
});

test('restores the whole tree in a place with an empty folder', async (t) => {
  const files = memoryFiles();
  const first = await placeOf(t, files);
  const id = await first.add('a subject', '# A subject\n');
  await first.sync.ready(first.context);
  const second = await placeOf(t, files);

  await second.sync.ready(second.context);

  assert.deepEqual(await second.tree(), await first.tree());
  assert.equal((await second.store.load(id, 'research')).markdown, '# A subject\n');
});

test('publishes extend, write, edit, move and delete, with removed documents, without holding up reads', async (t) => {
  const files = memoryFiles();
  const place = await placeOf(t, files);
  await place.sync.ready(place.context);
  const other = async () => {
    const reader = await placeOf(t, files);
    await reader.sync.ready(reader.context);
    return reader;
  };

  let parent = '';
  await place.change(async (store) => { parent = (await store.extend(undefined, { prose: { research: 'a parent' } })).view.node!.node.id; });
  let child = '';
  await place.change(async (store) => { child = (await store.extend(undefined, { prose: { research: 'a child' } })).view.node!.node.id; });
  await place.change((store) => store.write(child, 'research', undefined, '# A child\n'));
  await place.change((store) => store.edit(child, 'research', 'A child', 'The child'));
  assert.equal((await (await other()).store.load(child, 'research')).markdown, '# The child\n');
  await place.change((store) => store.move(child, parent));
  assert.equal((await (await other()).store.load(child, 'research')).parent?.node.id, parent);

  let release = () => {};
  files.hold = new Promise((resolve) => { release = resolve; });
  await place.store.delete(child);
  const published = files.written('head.json');
  place.sync.schedule(place.context);
  await until(() => files.mostAtOnce > 0 && files.calls.at(-1) === 'list');
  // The upload waits for the hold, while the tree can be read.
  assert.equal((await place.store.view(undefined, 50))?.view.children.length, 1);
  release();
  await published;

  const reader = await other();
  assert.deepEqual((await reader.tree()).map((node: { node: { id: string } }) => node.node.id), [parent]);
  assert.deepEqual((await reader.names()).filter((name) => name.endsWith('.md')), []);
  assert.deepEqual([...files.texts.keys()].filter((name) => name.startsWith('doc-')), [], 'no copy that the tree no longer uses');
});

test('first requests at the same time share one reconciliation, and a failed one leaves no tree and is tried again', async (t) => {
  const files = memoryFiles();
  const first = await placeOf(t, files);
  for (let each = 0; each < 10; each += 1) await first.add(`subject ${each}`, `# Subject ${each}\n`);
  await first.sync.ready(first.context);
  const second = await placeOf(t, files);
  const copy = Object.values(head(files).files as Record<string, string>).find((name) => name.startsWith('doc-'))!;
  files.fail = (call) => call === `read ${copy}` ? filesError('unavailable') : undefined;
  files.calls.length = 0;

  const results = await Promise.allSettled([1, 2, 3].map(() => second.sync.ready(second.context)));

  assert.ok(results.every((result) => result.status === 'rejected' && /not available now: try again later/.test(result.reason.message)));
  assert.equal(files.calls.filter((call) => call === 'read head.json').length, 1);
  assert.deepEqual(await second.names(), []);
  files.fail = () => undefined;
  await second.sync.ready(second.context);
  assert.deepEqual(await second.tree(), await first.tree());
});

test('an interrupted upload leaves the last snapshot usable, and the changes are published after a restart', async (t) => {
  const files = memoryFiles();
  const place = await placeOf(t, files);
  await place.add('first', '# First\n');
  await place.sync.ready(place.context);
  const published = files.texts.get('head.json');

  let count = 0;
  files.fail = (call) => call.startsWith('write doc-') && ++count === 2 ? filesError('unavailable') : undefined;
  for (let each = 0; each < 5; each += 1) await place.add(`more ${each}`, `# More ${each}\n`);
  place.sync.schedule(place.context);
  await until(() => place.context.errors.length > 0);
  assert.equal(files.texts.get('head.json'), published);
  assert.match(place.context.errors.join(), /not in the user's files yet/);
  const elsewhere = await placeOf(t, files);
  await elsewhere.sync.ready(elsewhere.context);
  assert.equal((await elsewhere.tree()).length, 1);

  files.fail = () => undefined;
  place.restart();
  await place.sync.ready(place.context);
  assert.equal(Object.keys(head(files).files).length, 7);
});

test('an interrupted restoration is finished at the next start', async (t) => {
  const files = memoryFiles();
  const first = await placeOf(t, files);
  const id = await first.add('a subject', '# Old\n');
  await first.sync.ready(first.context);
  const second = await placeOf(t, files);
  await second.sync.ready(second.context);
  await first.change(async (store) => {
    await store.edit(id, 'research', 'Old', 'New');
    await store.extend(undefined, { prose: { research: 'another subject' } });
  });

  // As a restoration leaves it when it stops after the documents: the old tree, with a document of the new one.
  const filepath = (await second.tree())[0].node.framing.research.filepath;
  await writeFile(join(second.path, filepath), '# New\n');
  second.restart();
  await second.sync.ready(second.context);

  assert.deepEqual(await second.tree(), await first.tree());
  assert.equal((await second.store.load(id, 'research')).markdown, '# New\n');
});

test('when both changed, the tree in the user\'s files wins', async (t) => {
  const files = memoryFiles();
  const first = await placeOf(t, files);
  const id = await first.add('a subject', '# Shared\n');
  await first.sync.ready(first.context);
  const second = await placeOf(t, files);
  await second.sync.ready(second.context);

  files.fail = (call) => call.startsWith('write') ? filesError('unavailable') : undefined;
  await second.store.edit(id, 'research', 'Shared', 'Second');
  second.sync.schedule(second.context);
  await until(() => second.context.errors.length > 0);
  files.fail = () => undefined;
  await first.change((store) => store.edit(id, 'research', 'Shared', 'First'));
  second.restart();
  await second.sync.ready(second.context);

  assert.equal((await second.store.load(id, 'research')).markdown, '# First\n');
  assert.deepEqual(await second.tree(), await first.tree());
});

for (const [what, prepare, message] of [
  ['the user has not allowed it', (files: MemoryFiles) => { files.fail = () => filesError('not-allowed'); }, /allow it where you signed in/],
  ['the files are full', (files: MemoryFiles) => { files.fail = (call) => call.startsWith('write') ? filesError('full') : undefined; }, /no more space: remove some/],
  ['the files are not available', (files: MemoryFiles) => { files.fail = () => filesError('unavailable'); }, /try again later/],
  ['the head is not JSON', (files: MemoryFiles) => { files.texts.set('head.json', '{'); }, /head\.json in the user's files is not JSON/],
  ['the head is not a head', (files: MemoryFiles) => { files.texts.set('head.json', '{"format":"agent-nav-mcp/1","files":{}}'); }, /is not a head of the tree/],
  ['the tree is removed', (files: MemoryFiles) => { files.texts.delete('head.json'); }, /have no tree, although this place had revision/],
] as const) {
  test(`fails to start, keeps the tree and its changes, and is not taken for an empty tree, when ${what}`, async (t) => {
    const files = memoryFiles();
    const place = await placeOf(t, files);
    const id = await place.add('a subject', '# Before\n');
    await place.add('another subject', '# Another\n');
    await place.sync.ready(place.context);
    await place.store.edit(id, 'research', 'Before', 'Pending');
    const tree = await place.tree();
    prepare(files);
    place.restart();

    await assert.rejects(place.sync.ready(place.context), message);

    assert.deepEqual(await place.tree(), tree);
    assert.equal((await place.store.load(id, 'research')).markdown, '# Pending\n');
  });
}

for (const [what, prepare, message] of [
  ['a file is missing', (files: MemoryFiles, copy: string) => { files.texts.delete(copy); }, /have no doc-/],
  ['a file has other text', (files: MemoryFiles, copy: string) => { files.texts.set(copy, 'changed'); }, /does not have the text that its name says/],
] as const) {
  test(`restores nothing in an empty folder when ${what}`, async (t) => {
    const files = memoryFiles();
    const first = await placeOf(t, files);
    await first.add('a subject', '# A subject\n');
    await first.sync.ready(first.context);
    prepare(files, Object.values(head(files).files as Record<string, string>).find((name) => name.startsWith('doc-'))!);
    const second = await placeOf(t, files);

    await assert.rejects(second.sync.ready(second.context), message);
    assert.deepEqual(await second.names(), []);
  });
}

test('refuses a tree from the user\'s files that names a document outside the folder', async (t) => {
  const files = memoryFiles();
  const first = await placeOf(t, files);
  await first.add('a subject', '# A subject\n');
  await first.sync.ready(first.context);
  const published = head(files);
  const tree = (await first.tree()).map((node: any) => ({ node: { ...node.node, framing: { research: { ...node.node.framing.research, filepath: '../x.research.md' } } } }));
  const text = JSON.stringify(tree);
  const { createHash } = await import('node:crypto');
  const copy = `tree-${createHash('sha256').update(text).digest('hex').slice(0, 20)}.json`;
  files.texts.set(copy, text);
  const doc = Object.values(published.files as Record<string, string>).find((name) => name.startsWith('doc-'));
  files.texts.set('head.json', JSON.stringify({ ...published, revision: 'f'.repeat(24), files: { 'tree.json': copy, '../x.research.md': doc } }));
  const second = await placeOf(t, files);

  await assert.rejects(second.sync.ready(second.context), /could not be restored/);
  assert.deepEqual(await second.names(), []);
});

test('a planned stop waits for the upload that is running, and publishes the changes that came after it', async (t) => {
  const files = memoryFiles();
  const place = await placeOf(t, files);
  await place.add('first', '# First\n');
  await place.sync.ready(place.context);
  let release!: () => void;
  files.hold = new Promise((resolve) => { release = resolve; });
  await place.add('second', '# Second\n');
  place.sync.schedule(place.context);
  await until(() => files.mostAtOnce > 0 && files.calls.at(-1) === 'list');
  await place.add('third', '# Third\n');

  let stopped = false;
  const stop = place.sync.flush(stopOf()).then(() => { stopped = true; });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(stopped, false, 'it waits for the upload');
  release();
  await stop;

  assert.equal(Object.keys(head(files).files).length, 4);
  const elsewhere = await placeOf(t, files);
  await elsewhere.sync.ready(elsewhere.context);
  assert.deepEqual(await elsewhere.tree(), await place.tree());
});

test('a planned stop without changes writes nothing, and an instance that answered nothing reads nothing', async (t) => {
  const files = memoryFiles();
  const place = await placeOf(t, files);
  await place.add('first', '# First\n');
  await place.sync.ready(place.context);
  const before = writes(files).length;
  await place.sync.flush(stopOf());
  assert.equal(writes(files).length, before);

  place.restart();
  const calls = files.calls.length;
  await place.sync.flush(stopOf());
  assert.equal(files.calls.length, calls);
});

test('a planned stop that fails keeps the changes, and the next start publishes them', async (t) => {
  const files = memoryFiles();
  const place = await placeOf(t, files);
  await place.add('first', '# First\n');
  await place.sync.ready(place.context);
  await place.add('second', '# Second\n');
  files.fail = (call) => call.startsWith('write ') ? filesError('full') : undefined;

  await assert.rejects(place.sync.flush(stopOf()), /did not reach the user's files before the stop. They stay in the folder for the next start. The user's files have no more space/);

  files.fail = () => undefined;
  place.restart();
  await place.sync.ready(place.context);
  assert.equal(Object.keys(head(files).files).length, 3);
});

test('a planned stop that runs out of time keeps the changes, and the user\'s files win when they changed meanwhile', async (t) => {
  const files = memoryFiles();
  const place = await placeOf(t, files);
  await place.add('first', '# First\n');
  await place.sync.ready(place.context);
  const elsewhere = await placeOf(t, files);
  await elsewhere.sync.ready(elsewhere.context);
  await place.add('second', '# Second\n');
  let release!: () => void;
  files.hold = new Promise((resolve) => { release = resolve; });

  const stop = stopOf();
  const flushed = place.sync.flush(stop);
  await until(() => files.mostAtOnce > 0);
  stop.end();
  await assert.rejects(flushed, /grace period ended before the changes of the tree were in the user's files/);
  // As the root does once the stop is over: the user's files refuse what the stopped instance still writes.
  files.fail = (call) => call.startsWith('write ') ? new Error('the stop is over') : undefined;
  release();
  await new Promise((resolve) => setTimeout(resolve, 20));
  files.hold = Promise.resolve();
  files.fail = () => undefined;
  await elsewhere.change((store) => store.extend(undefined, { prose: { research: 'from elsewhere' } }));

  place.restart();
  await place.sync.ready(place.context);
  assert.deepEqual(await place.tree(), await elsewhere.tree());
});
