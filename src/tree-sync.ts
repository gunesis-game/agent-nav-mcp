import { createHash, randomBytes } from 'node:crypto';
import type { Context } from '../config/context.ts';
import type { StopContext } from '../config/stop-context.ts';
import type { UserFilesError } from '../config/user-files-error.ts';
import { TreeDisk } from './tree-disk.ts';
import type { TreeFiles } from './tree-files.ts';
import type { TreeFolder } from './tree-folder.ts';
import type { TreeStore } from './tree-store.ts';

/** The user's files accept the context of a request, and that of a planned stop while it lasts. */
type FilesContext = Context | StopContext;

/** A snapshot of the tree that was published in the user's files: each file of the tree, by the name of its copy there. */
interface TreeHead {
  readonly format: string;
  readonly revision: string;
  readonly files: Readonly<Record<string, string>>;
}

/** What the tree in the folder is based on, kept beside it, so that it survives a sudden stop. */
interface TreeCheckpoint {
  /** The head that this place last published or restored. */
  readonly confirmed?: TreeHead;
  /** The revision of a head that this place is publishing: once the user's files have it, the tree is based on that too. */
  readonly publishing?: string;
}

/**
 * Keeps the tree in the folder in line with the user's files, which follow them to every place. The folder stays where
 * the tools work; the user's files get a copy of each file of the tree, named after its text, so that a file is only
 * written once and a copy that is being written never replaces one that is in use. A head names the copies of one
 * snapshot, and is written last, so the user's files have either the old snapshot or the new one.
 *
 * When both changed, the user's files win: the tree that was published there replaces the one here. Only one place may
 * change the tree at a time, because the user's files have no lock or conditional write.
 */
export class TreeSync {
  static readonly #format = 'agent-nav-mcp/1';
  static readonly #head = 'head.json';
  static readonly #checkpoint = 'sync.json';
  /** How many files go to or come from the user's files at the same time. */
  static readonly #batch = 8;
  static readonly #copy = /^(tree-[0-9a-f]{20}\.json|doc-[0-9a-f]{20}\.md)$/;

  readonly #store: TreeStore;
  readonly #disk: TreeDisk;
  readonly #files: TreeFiles;
  #ready: Promise<void> | undefined;
  #scheduled: FilesContext | undefined;
  #last: Promise<unknown> = Promise.resolve();

  constructor(store: TreeStore, folder: TreeFolder, files: TreeFiles) {
    this.#store = store;
    this.#disk = new TreeDisk(folder);
    this.#files = files;
  }

  /**
   * Brings the tree in line with the user's files once, before the first request is answered. Requests that come at the
   * same time wait for the same; after a failure, the next request tries again.
   */
  ready(context: FilesContext): Promise<void> {
    this.#ready ??= this.#inTurn(() => this.#reconcile(context)).catch((error) => {
      this.#ready = undefined;
      throw new Error(`The tree could not be brought in line with the user's files. ${this.#explain(error)}`, { cause: error });
    });
    return this.#ready;
  }

  /**
   * Publishes the changes of the tree in the background, after what is running. Changes in the meantime join it. A
   * failure keeps them in the folder, for the next change or start.
   */
  schedule(context: Context): void {
    const idle = this.#scheduled === undefined;
    this.#scheduled = context;
    if (!idle) return;
    void this.#inTurn(async () => {
      const latest = this.#scheduled!;
      this.#scheduled = undefined;
      try {
        await this.#reconcile(latest);
      } catch (error) {
        latest.logger.error.enqueue(new Error(`The changes of the tree are not in the user's files yet. ${this.#explain(error)}`, { cause: error }));
      }
    });
  }

  /**
   * Publishes the changes that are not in the user's files yet before a planned stop: after the upload that is running,
   * and after changes of requests that finish in the meantime. Without changes it writes nothing. Whatever is not done
   * when the grace period ends stays in the folder, and the next start publishes it.
   */
  async flush(context: StopContext): Promise<void> {
    // An instance that never reconciled changed nothing, and its next start reconciles anyway.
    if (this.#ready === undefined) return;
    let abort: () => void = () => {};
    const over = new Promise<never>((_, reject) => {
      abort = () => reject(new Error('The grace period ended before the changes of the tree were in the user\'s files. They stay in the folder for the next start.'));
      if (context.signal.aborted) abort();
      else context.signal.addEventListener('abort', abort, { once: true });
    });
    const work = this.#flush(context);
    // After the grace period the work may still fail, when nobody waits for it any more.
    work.catch(() => {});
    try {
      await Promise.race([over, work]);
    } finally {
      context.signal.removeEventListener('abort', abort);
    }
  }

  async #flush(context: StopContext): Promise<void> {
    try {
      do await this.#inTurn(() => this.#reconcile(context));
      while (this.#scheduled !== undefined);
    } catch (error) {
      throw new Error(`The changes of the tree did not reach the user's files before the stop. They stay in the folder for the next start. ${this.#explain(error)}`, { cause: error });
    }
  }

  async #reconcile(context: FilesContext): Promise<void> {
    const checkpoint = await this.#readCheckpoint();
    const head = await this.#readHead(context);
    const local = await this.#store.snapshot();
    const names = this.#namesOf(local);
    if (head === undefined) {
      if (checkpoint.confirmed !== undefined) {
        throw new Error(`The user's files have no tree, although this place had revision ${checkpoint.confirmed.revision} from them. They are not taken for an empty tree.`);
      }
      if (local.has('tree.json')) await this.#publish(context, undefined, local, names);
      return;
    }
    if (this.#same(names, head.files)) return this.#confirm(checkpoint, head);
    const based = head.revision === checkpoint.confirmed?.revision || head.revision === checkpoint.publishing;
    if (based && local.has('tree.json')) return this.#publish(context, head, local, names);
    await this.#restore(context, head);
  }

  async #publish(context: FilesContext, base: TreeHead | undefined, local: ReadonlyMap<string, string>, names: Record<string, string>): Promise<void> {
    const head: TreeHead = { format: TreeSync.#format, revision: randomBytes(12).toString('hex'), files: names };
    await this.#writeCheckpoint({ confirmed: base, publishing: head.revision });
    const present = new Set(await this.#files.list(context));
    const copies = new Map(Object.entries(names).map(([name, copy]) => [copy, local.get(name)!]));
    await this.#inBatches([...copies].filter(([copy]) => !present.has(copy)), ([copy, text]) => this.#files.write(context, copy, text));
    const listed = await this.#files.list(context);
    const lost = [...copies.keys()].find((copy) => !listed.includes(copy));
    if (lost !== undefined) throw new Error(`${lost} is not in the user's files after it was written.`);
    const current = await this.#readHead(context);
    if (current?.revision !== base?.revision) {
      if (current === undefined) throw new Error(`The tree was removed from the user's files while this place was publishing.`);
      return this.#restore(context, current);
    }
    await this.#files.write(context, TreeSync.#head, JSON.stringify(head));
    await this.#writeCheckpoint({ confirmed: head });
    const unused = listed.filter((name) => TreeSync.#copy.test(name) && !copies.has(name));
    await this.#inBatches(unused, (name) => this.#files.remove(context, name)).catch((error) => {
      context.logger.warn.enqueue(new Error(`Copies that the tree no longer uses stay in the user's files. ${this.#explain(error)}`, { cause: error }));
    });
  }

  async #restore(context: FilesContext, head: TreeHead): Promise<void> {
    const files = new Map<string, string>();
    await this.#inBatches(Object.entries(head.files), async ([name, copy]) => {
      const text = await this.#files.read(context, copy);
      if (text === undefined) throw new Error(`The user's files have no ${copy}, which revision ${head.revision} names.`);
      if (this.#copyOf(name, text) !== copy) throw new Error(`${copy} in the user's files does not have the text that its name says.`);
      files.set(name, text);
    });
    try {
      await this.#store.restore(files);
    } catch (error) {
      throw new Error(`Revision ${head.revision} in the user's files could not be restored: ${this.#explain(error)}`, { cause: error });
    }
    await this.#writeCheckpoint({ confirmed: head });
  }

  async #confirm(checkpoint: TreeCheckpoint, head: TreeHead): Promise<void> {
    if (checkpoint.confirmed?.revision !== head.revision || checkpoint.publishing !== undefined) await this.#writeCheckpoint({ confirmed: head });
  }

  async #readHead(context: FilesContext): Promise<TreeHead | undefined> {
    const text = await this.#files.read(context, TreeSync.#head);
    return text === undefined ? undefined : this.#checkHead(this.#parse(text, `${TreeSync.#head} in the user's files`), `${TreeSync.#head} in the user's files`);
  }

  async #readCheckpoint(): Promise<TreeCheckpoint> {
    const text = await this.#disk.read(TreeSync.#checkpoint);
    if (text === undefined) return {};
    const where = `${TreeSync.#checkpoint} in the folder`;
    const { confirmed, publishing } = this.#parse(text, where) ?? {};
    if (publishing !== undefined && !/^[0-9a-f]{24}$/.test(publishing)) throw new Error(`${where} has no valid revision.`);
    return { confirmed: confirmed === undefined ? undefined : this.#checkHead(confirmed, where), publishing };
  }

  #writeCheckpoint(checkpoint: TreeCheckpoint): Promise<void> {
    return this.#disk.write(TreeSync.#checkpoint, JSON.stringify(checkpoint));
  }

  #parse(text: string, where: string): any {
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`${where} is not JSON.`);
    }
  }

  /** The tree has one copy for tree.json, and one for each document. Which documents it names is for the store to check. */
  #checkHead(value: any, where: string): TreeHead {
    const files = value?.files;
    const valid = value?.format === TreeSync.#format && /^[0-9a-f]{24}$/.test(value?.revision)
      && typeof files === 'object' && files !== null && !Array.isArray(files) && Object.hasOwn(files, 'tree.json')
      && Object.entries(files).every(([name, copy]) => typeof copy === 'string' && TreeSync.#copy.test(copy) && (name === 'tree.json') === copy.startsWith('tree-'));
    if (!valid) throw new Error(`${where} is not a head of the tree.`);
    return { format: value.format, revision: value.revision, files };
  }

  #namesOf(local: ReadonlyMap<string, string>): Record<string, string> {
    return Object.fromEntries([...local].map(([name, text]) => [name, this.#copyOf(name, text)]));
  }

  #copyOf(name: string, text: string): string {
    const hash = createHash('sha256').update(text).digest('hex').slice(0, 20);
    return name === 'tree.json' ? `tree-${hash}.json` : `doc-${hash}.md`;
  }

  #same(names: Readonly<Record<string, string>>, files: Readonly<Record<string, string>>): boolean {
    const entries = Object.entries(names);
    return entries.length === Object.keys(files).length && entries.every(([name, copy]) => files[name] === copy);
  }

  /** Waits for every file of a batch, also when one fails, so that no write is still running when the next work starts. */
  async #inBatches<T>(items: readonly T[], work: (item: T) => Promise<unknown>): Promise<void> {
    for (let start = 0; start < items.length; start += TreeSync.#batch) {
      const failed = (await Promise.allSettled(items.slice(start, start + TreeSync.#batch).map(work))).find((each) => each.status === 'rejected');
      if (failed !== undefined) throw failed.reason;
    }
  }

  /** Says what the user can do about a failure of the user's files, and otherwise what went wrong. */
  #explain(error: unknown): string {
    switch ((error as Partial<UserFilesError> | undefined)?.reason) {
      case 'not-allowed': return 'The user has not allowed the root to keep their files, or that permission has ended: allow it where you signed in.';
      case 'full': return 'The user\'s files have no more space: remove some.';
      case 'unavailable': return 'The user\'s files are not available now: try again later.';
      default: return error instanceof Error ? error.message : String(error);
    }
  }

  #inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = this.#last.then(work);
    this.#last = result.catch(() => {});
    return result;
  }
}
