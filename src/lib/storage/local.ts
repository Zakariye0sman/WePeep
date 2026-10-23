// Files in a folder on this machine.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { assertSafeKey, type Storage } from "@/lib/storage";

export class LocalStorage implements Storage {
  /** The folder, as a whole path (lib/site/backups.ts copies the uploads from it). */
  readonly root: string;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  private fileFor(key: string): string {
    assertSafeKey(key);
    const file = path.resolve(this.root, key);
    if (!file.startsWith(this.root + path.sep)) throw new Error("not a storage key");
    return file;
  }

  async put(key: string, data: Buffer, _contentType?: string): Promise<void> {
    void _contentType;   // (a folder keeps no content type: the database row does)
    const file = this.fileFor(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data);
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.fileFor(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.fileFor(key), { force: true });
  }
}
