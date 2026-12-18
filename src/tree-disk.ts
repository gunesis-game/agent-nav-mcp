import { readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TreeFolder } from './tree-folder.ts';

/** The files in the folder of the tree, each written so that it has either the old or the new content, also after a sudden stop. */
export class TreeDisk {
  readonly #folder: TreeFolder;

  constructor(folder: TreeFolder) {
    this.#folder = folder;
  }

  /** Returns undefined if there is no such file. */
  async read(name: string): Promise<string | undefined> {
    try {
      return await readFile(this.#path(name), 'utf8');
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
      throw error;
    }
  }

  async write(name: string, content: string): Promise<void> {
    const unfinished = this.#path(`${name}.unfinished`);
    // With "s", a write is only done once it is on the disk. The root runs an app without access to fsync.
    await rm(unfinished, { force: true });
    await writeFile(unfinished, content, { flag: 'as' });
    await rename(unfinished, this.#path(name));
  }

  /** Removing a file that is not there does nothing. */
  remove(name: string): Promise<void> {
    return rm(this.#path(name), { force: true });
  }

  names(): Promise<string[]> {
    return readdir(this.#folder.path);
  }

  #path(name: string): string {
    return join(this.#folder.path, name);
  }
}
