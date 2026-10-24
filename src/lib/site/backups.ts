// Copies of the site's data, made once a day by the background worker (lib/jobs/loop.ts), to put things right after a
// failure: a change that went wrong, a row or a file deleted by mistake. They are kept in one folder beside the site
// (BACKUPS_DIR, set for the live site alone by scripts/live.mjs) with the copies of the database made before it is
// changed (scripts/live-copy.mjs), and every copy is deleted after BACKUP_KEPT_DAYS days, as the Privacy Policy says.
//   - The database, `database-<date>-<time>.json.gz` (UTC): every table's rows (scripts/lib/postgres.mjs,
//     dumpDatabase), kept only once it reads back whole. Supabase's free plan keeps no copies of its own (its paid plans
//     do), so these are the ones there are. `npm run db:restore -- <file>` puts one back into an empty database.
//   - The uploads, where they are a folder on this computer: `uploads-<date>-<time>/`, each finished file linked in under
//     its own key. A hard link takes no room of its own, and keeps the file after the site deletes it (files are written
//     once, under a new key each time, and never changed). A file still being worked on is never copied: a video waiting
//     to have its faces blurred or to be trimmed arrives whole, and the site keeps nothing of it once the new one is made.
// They are on the same computer as the site, so they do not survive losing it.
import { copyFile, link, mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";

import { databaseAddress, db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { LocalStorage } from "@/lib/storage/local";

import { dumpDatabase } from "../../../scripts/lib/postgres.mjs";
import { writeCopy } from "../../../scripts/live-copy.mjs";

/** How long a copy is kept. */
export const BACKUP_KEPT_DAYS = 7;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** (an hour short of its time, since this is looked at once an hour) */
const KEPT_MS = BACKUP_KEPT_DAYS * DAY - HOUR;

/** When a daily copy was made, in its name (UTC): `2026-10-17-1851`. */
const stamp = (at: Date) => at.toISOString().slice(0, 16).replace("T", "-").replace(":", "");
const stampedAt = (text: string) => {
  const [year, month, day, time] = text.split("-");
  return Date.UTC(Number(year), Number(month) - 1, Number(day), Number(time.slice(0, 2)), Number(time.slice(2)));
};

/** A daily copy of the database; and any copy of it (daily, or made before a change), half-made ones too. */
const DAILY = /^database-\d{4}-\d{2}-\d{2}-\d{4}\.json\.gz$/;
const OF_THE_DATABASE = /^database-\d{4}-\d{2}-\d{2}-[\w.-]+\.json\.gz(\.partial)?$/;
const OF_THE_UPLOADS = /^uploads-(\d{4}-\d{2}-\d{2}-\d{4})(\.partial)?$/;

/**
 * Makes the day's copies, if none was made in the last day, then deletes every copy in the folder that is older than
 * BACKUP_KEPT_DAYS days: of the database (the daily ones, and those made before a change) and of the uploads. Nothing
 * else in the folder is touched. Gives back what it made and deleted; if a copy could not be made, it says why after
 * deleting.
 */
export async function backUp(now = new Date(), folder = process.env.BACKUPS_DIR): Promise<{ made: string | null; files: number; deleted: string[] }> {
  if (!folder) return { made: null, files: 0, deleted: [] };
  await mkdir(folder, { recursive: true });
  const copies: { name: string; age: number; partial: boolean }[] = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (entry.isFile() && OF_THE_DATABASE.test(entry.name)) {
      copies.push({ name: entry.name, age: now.getTime() - (await stat(path.join(folder, entry.name))).mtimeMs, partial: entry.name.endsWith(".partial") });
    }
    const uploads = entry.isDirectory() ? OF_THE_UPLOADS.exec(entry.name) : null;
    if (uploads) copies.push({ name: entry.name, age: now.getTime() - stampedAt(uploads[1]), partial: Boolean(uploads[2]) });
  }

  let made: string | null = null;
  let files = 0;
  const failures: unknown[] = [];
  if (!copies.some((copy) => DAILY.test(copy.name) && copy.age < DAY)) {
    const at = stamp(now);
    try {
      made = await copyDatabase(folder, `database-${at}.json.gz`);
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

/** The database as it is now: every table's rows, kept only once the copy reads back whole (scripts/live-copy.mjs). */
async function copyDatabase(folder: string, name: string): Promise<string> {
  writeCopy(await dumpDatabase(databaseAddress()), folder, name);
  return name;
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
