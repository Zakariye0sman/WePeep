// Where uploaded files are kept. One small interface, two places behind it: a folder on this machine (development,
// or one server) and any S3-compatible storage (production). Everything else in the app only knows a file's key.
import path from "node:path";

import { LocalStorage } from "@/lib/storage/local";
import { S3Storage } from "@/lib/storage/s3";

export interface Storage {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  /** The file, or null if there is none under that key. */
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
}

/** A key is letters, digits, dashes, dots and slashes: never a way out of the storage's own folder or bucket. */
export function assertSafeKey(key: string): void {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*(\/[a-zA-Z0-9][a-zA-Z0-9._-]*)*$/.test(key) || key.includes("..")) {
    throw new Error("not a storage key");
  }
}

let storage: Storage | null = null;
const driver = () => (process.env.STORAGE_DRIVER ?? "local").toLowerCase();
const localFolder = () => process.env.STORAGE_LOCAL_DIR ?? "./storage";

export function getStorage(): Storage {
  if (storage) return storage;
  if (driver() === "s3") storage = S3Storage.fromEnvironment();
  else if (driver() === "local") storage = new LocalStorage(localFolder());
  else throw new Error(`STORAGE_DRIVER must be "local" or "s3", not ${JSON.stringify(driver())}`);
  return storage;
}

/** The folder the uploads are kept in, when it is a folder on this machine (not S3-compatible storage). */
export function localUploadsFolder(): string | null {
  return driver() === "local" ? path.resolve(localFolder()) : null;
}
