// A copy of the database, made once a day by the background worker (lib/jobs/loop.ts), to put things right after a
// failure: a change that went wrong, a damaged file. The copies are kept in one folder beside the site, with those made
// by hand before a change to it, and every copy is deleted after BACKUP_KEPT_DAYS days, as the Privacy Policy says.
// Made only where DATABASE_BACKUPS names that folder (the live site: scripts/live.mjs), and only of SQLite: a hosted
// Postgres has its host's own backups. The uploads (pictures and videos) are not copied.
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";

import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { PrismaClient } from "@/generated/prisma/client";
import { db } from "@/lib/db";

/** How long a copy of the database is kept. */
export const BACKUP_KEPT_DAYS = 7;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The database's file, when it is SQLite: `file:./live.db` is `./live.db`. */
export function databaseFile(url = process.env.DATABASE_URL ?? "file:./dev.db"): string | null {
  if (!url.startsWith("file:")) return null;
  return url.slice("file:".length).split("?")[0] || null;
}

/** When a daily copy was made, in its name (UTC): `2026-10-17-1851`. */
const stamp = (at: Date) => at.toISOString().slice(0, 16).replace("T", "-").replace(":", "");
const literally = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Makes the day's copy, if none was made in the last day, then deletes every copy of this database in the folder (the
 * daily ones, and those made before a change) that is older than BACKUP_KEPT_DAYS days. Nothing else in the folder is
 * touched. Gives back what it made and what it deleted; if the copy could not be made, it says why after deleting.
 */
export async function backupDatabase(now = new Date(), folder = process.env.DATABASE_BACKUPS): Promise<{ made: string | null; deleted: string[] }> {
  const file = databaseFile();
  if (!folder || !file) return { made: null, deleted: [] };
  const base = literally(path.basename(file).replace(/\.db$/i, ""));
  const daily = new RegExp(`^${base}-\\d{4}-\\d{2}-\\d{2}-\\d{4}\\.db$`);
  const copyOfIt = new RegExp(`^${base}-\\d{4}-\\d{2}-\\d{2}-[\\w.-]+\\.db(\\.partial)?$`);
  await mkdir(folder, { recursive: true });
  const copies = await Promise.all(
    (await readdir(folder)).filter((name) => copyOfIt.test(name)).map(async (name) => ({ name, age: now.getTime() - (await stat(path.join(folder, name))).mtimeMs })),
  );

  let made: string | null = null;
  let failure: unknown = null;
  if (!copies.some((copy) => daily.test(copy.name) && copy.age < DAY)) {
    const name = `${path.basename(file).replace(/\.db$/i, "")}-${stamp(now)}.db`;
    const partial = path.join(folder, `${name}.partial`);
    try {
      // (whole and consistent while people use the site; written under another name until it has been checked)
      await rm(partial, { force: true });
      await db.$executeRawUnsafe("VACUUM INTO ?", partial);
      await checkCopy(partial);
      await rename(partial, path.join(folder, name));
      made = name;
    } catch (error) {
      failure = error;
      await rm(partial, { force: true }).catch(() => undefined);
    }
  }

  const deleted: string[] = [];
  for (const copy of copies) {
    // (a copy an hour short of its time, since this is looked at once an hour; a half-made one left by a stop, after an hour)
    const kept = copy.name.endsWith(".partial") ? HOUR : BACKUP_KEPT_DAYS * DAY - HOUR;
    if (copy.age < kept) continue;
    await rm(path.join(folder, copy.name), { force: true });
    deleted.push(copy.name);
  }
  if (failure) throw new Error(`The day's copy of the database could not be made (${deleted.length} old copies deleted).`, { cause: failure });
  return { made, deleted };
}

/** A copy is kept only if SQLite finds nothing wrong in it. */
async function checkCopy(file: string): Promise<void> {
  const copy = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: `file:${file.replace(/\\/g, "/")}` }) });
  try {
    const said = (await copy.$queryRawUnsafe<{ integrity_check: string }[]>("PRAGMA integrity_check")).map((row) => row.integrity_check).join("; ");
    if (said !== "ok") throw new Error(`The copy is damaged: ${said.slice(0, 200)}`);
  } finally {
    await copy.$disconnect();
  }
}
