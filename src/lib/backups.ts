// Copies of the site's data, made once a day by the background worker (lib/jobs/loop.ts), to put things right after a
// failure: a change that went wrong, a damaged file, a file deleted by mistake. They are kept in one folder beside the
// site (BACKUPS_DIR, set for the live site alone by scripts/live.mjs) with the copies of the database made before it is
// changed (scripts/live-copy.mjs), and every copy is deleted after BACKUP_KEPT_DAYS days, as the Privacy Policy says.
//   - The database, `live-<date>-<time>.db` (UTC). SQLite only: a hosted Postgres has its host's own backups.
//   - The uploads, where they are a folder on this computer: `uploads-<date>-<time>/`, each finished file linked in under
//     its own key. A hard link takes no room of its own, and keeps the file after the site deletes it (files are written
//     once, under a new key each time, and never changed). A file still being worked on is never copied: a video waiting
//     to have its faces blurred or to be trimmed arrives whole, and the site keeps nothing of it once the new one is made.
// They are on the same computer as the site, so they do not survive losing it.
import { copyFile, link, mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";

import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { PrismaClient } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { LocalStorage } from "@/lib/storage/local";

/** How long a copy is kept. */
export const BACKUP_KEPT_DAYS = 7;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** (an hour short of its time, since this is looked at once an hour) */
const KEPT_MS = BACKUP_KEPT_DAYS * DAY - HOUR;

/** The database's file, when it is SQLite: `file:./live.db` is `./live.db`. */
export function databaseFile(url = process.env.DATABASE_URL ?? "file:./dev.db"): string | null {
  if (!url.startsWith("file:")) return null;
  return url.slice("file:".length).split("?")[0] || null;
}

/** When a daily copy was made, in its name (UTC): `2026-10-17-1851`. */
const stamp = (at: Date) => at.toISOString().slice(0, 16).replace("T", "-").replace(":", "");
const stampedAt = (text: string) => {
  const [year, month, day, time] = text.split("-");
  return Date.UTC(Number(year), Number(month) - 1, Number(day), Number(time.slice(0, 2)), Number(time.slice(2)));
};
const literally = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Makes the day's copies, if none was made in the last day, then deletes every copy in the folder that is older than
 * BACKUP_KEPT_DAYS days: of this database (the daily ones, and those made before a change) and of the uploads. Nothing
 * else in the folder is touched. Gives back what it made and deleted; if a copy could not be made, it says why after
 * deleting.
 */
export async function backUp(now = new Date(), folder = process.env.BACKUPS_DIR): Promise<{ made: string | null; files: number; deleted: string[] }> {
  const file = databaseFile();
  if (!folder || !file) return { made: null, files: 0, deleted: [] };
  const name = path.basename(file).replace(/\.db$/i, "");
  const daily = new RegExp(`^${literally(name)}-\\d{4}-\\d{2}-\\d{2}-\\d{4}\\.db$`);
  const ofTheDatabase = new RegExp(`^${literally(name)}-\\d{4}-\\d{2}-\\d{2}-[\\w.-]+\\.db(\\.partial)?$`);
  const ofTheUploads = /^uploads-(\d{4}-\d{2}-\d{2}-\d{4})(\.partial)?$/;
  await mkdir(folder, { recursive: true });
  const copies: { name: string; age: number; partial: boolean }[] = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (entry.isFile() && ofTheDatabase.test(entry.name)) {
      copies.push({ name: entry.name, age: now.getTime() - (await stat(path.join(folder, entry.name))).mtimeMs, partial: entry.name.endsWith(".partial") });
    }
    const uploads = entry.isDirectory() ? ofTheUploads.exec(entry.name) : null;
    if (uploads) copies.push({ name: entry.name, age: now.getTime() - stampedAt(uploads[1]), partial: Boolean(uploads[2]) });
  }

  let made: string | null = null;
  let files = 0;
  const failures: unknown[] = [];
  if (!copies.some((copy) => daily.test(copy.name) && copy.age < DAY)) {
    const at = stamp(now);
    try {
      made = await copyDatabase(folder, `${name}-${at}.db`);
    } catch (error) {
      failures.push(error);
    }
    try {
      files = await copyUploads(path.join(folder, `uploads-${at}`));
    } catch (error) {
      failures.push(error);
    }
  }

  const deleted: string[] = [];
  for (const copy of copies) {
    if (copy.age < (copy.partial ? HOUR : KEPT_MS)) continue;   // (a half-made one, left by a stop, goes after an hour)
    await rm(path.join(folder, copy.name), { recursive: true, force: true });
    deleted.push(copy.name);
  }
  if (failures.length) throw new AggregateError(failures, `The day's copies could not all be made (${deleted.length} old copies deleted).`);
  return { made, files, deleted };
}

/** The database as it is now, whole while people use the site, written under another name until it has been checked. */
async function copyDatabase(folder: string, name: string): Promise<string> {
  const partial = path.join(folder, `${name}.partial`);
  try {
    await rm(partial, { force: true });
    await db.$executeRawUnsafe("VACUUM INTO ?", partial);
    await checkCopy(partial);
    await rename(partial, path.join(folder, name));
    return name;
  } catch (error) {
    await rm(partial, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** A copy is kept only if SQLite finds nothing wrong in it. */
async function checkCopy(file: string): Promise<void> {
  const copy = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: `file:${file.replace(/\\/g, "/")}` }) });
  try {
    const said = (await copy.$queryRawUnsafe<{ integrity_check: string }[]>("PRAGMA integrity_check")).map((row) => row.integrity_check).join("; ");
    if (said !== "ok") throw new Error(`The copy of the database is damaged: ${said.slice(0, 200)}`);
  } finally {
    await copy.$disconnect();
  }
}

/** Every finished upload, linked (or, where that cannot be done, copied) into `target` under its own key. How many. */
async function copyUploads(target: string): Promise<number> {
  // (only where they are a folder on this computer: S3-compatible storage keeps its own copies)
  if ((process.env.STORAGE_DRIVER ?? "local").toLowerCase() !== "local") return 0;
  const storage = getStorage();
  if (!(storage instanceof LocalStorage)) return 0;
  const root = storage.root;
  const partial = `${target}.partial`;
  await rm(partial, { recursive: true, force: true });
  await mkdir(partial, { recursive: true });
  let files = 0;
  for (const { storageKey } of await db.mediaAsset.findMany({ where: { status: "READY" }, select: { storageKey: true } })) {
    const from = path.resolve(root, storageKey);
    if (!from.startsWith(root + path.sep)) continue;   // (never anything outside the uploads)
    const to = path.join(partial, path.relative(root, from));
    await mkdir(path.dirname(to), { recursive: true });
    if (await linkOrCopy(from, to)) files += 1;
  }
  await rename(partial, target);
  return files;
}

/** False when the file is gone (deleted since the list was read). */
async function linkOrCopy(from: string, to: string): Promise<boolean> {
  try {
    await link(from, to);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
  }
  try {
    await copyFile(from, to);   // (where a link cannot be made: another drive, or a file system without them)
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}
