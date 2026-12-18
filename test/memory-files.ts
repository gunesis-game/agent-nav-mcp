import type { UserFilesError } from '../config/user-files-error.ts';
import type { TreeFiles } from '../src/tree-files.ts';

/**
 * What a test can do to the user's files: see what was written, fail a call, or hold writes until it lets them go. A type
 * and a plain object, not an interface or a class, because the contract allows those only in the root and in tests.
 */
export type MemoryFiles = TreeFiles & {
  readonly texts: Map<string, string>;
  /** Every call, as "write name", "read name", "list" or "remove name", in order. */
  readonly calls: string[];
  /** The most writes that ran at the same time. */
  readonly mostAtOnce: number;
  /** Fails each call for which it returns an error. */
  fail: (call: string) => Error | undefined;
  /** Writes wait for this. */
  hold: Promise<void>;
  /** Resolves after the next write of a name. */
  written(name: string): Promise<void>;
};

/** An error of the root, with a reason. */
export const filesError = (reason: UserFilesError['reason']): UserFilesError => Object.assign(new Error(`files ${reason}`), { reason });

/** The user's files, as the contract describes them, kept in memory. */
export const memoryFiles = (): MemoryFiles => {
  const pattern = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+)?$/;
  const waiting: { name: string; resolve: () => void }[] = [];
  let atOnce = 0;
  const files: MemoryFiles = {
    texts: new Map(),
    calls: [],
    mostAtOnce: 0,
    fail: () => undefined,
    hold: Promise.resolve(),
    written: (name) => new Promise((resolve) => waiting.push({ name, resolve })),
    async read(_context, name) {
      enter(`read ${name}`);
      return files.texts.get(name);
    },
    async write(_context, name, text) {
      atOnce += 1;
      (files as { mostAtOnce: number }).mostAtOnce = Math.max(files.mostAtOnce, atOnce);
      try {
        await files.hold;
        enter(`write ${name}`);
        files.texts.set(name, text);
      } finally {
        atOnce -= 1;
      }
      for (const each of waiting.filter((one) => one.name === name)) {
        waiting.splice(waiting.indexOf(each), 1);
        each.resolve();
      }
    },
    async list() {
      enter('list');
      return [...files.texts.keys()];
    },
    async remove(_context, name) {
      enter(`remove ${name}`);
      files.texts.delete(name);
    },
  };
  const enter = (call: string): void => {
    const name = call.split(' ')[1];
    if (name !== undefined && (name.length > 32 || !pattern.test(name))) throw new TypeError(`"${name}" is not the name of a file`);
    const error = files.fail(call);
    if (error !== undefined) throw error;
    files.calls.push(call);
  };
  return files;
};
