// A copy of the live database before `npm run live:build` changes it (scripts/live.mjs): when a migration is waiting to
// be applied, the database as it is, checked, in the backups folder, named for the change it comes before
// (`live-2026-10-17-1902-before-save_folders.db`). It is deleted after a week with the daily copies (src/lib/site/backups.ts).
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";

import Database from "better-sqlite3";

/** The database's file, when it is SQLite: `file:./live.db` is `./live.db`. */
export function sqliteFile(url) {
  return url?.startsWith("file:") ? url.slice("file:".length).split("?")[0] || null : null;
}

/** The migrations not yet applied to the database in `file`, oldest first. */
export function waitingMigrations(file, migrations = "prisma/migrations") {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  let done = new Set();
  try {
    done = new Set(db.prepare("select migration_name from _prisma_migrations where finished_at is not null and rolled_back_at is null").all().map((row) => row.migration_name));
  } catch {
    // (no record of migrations yet: all of them are waiting)
  } finally {
    db.close();
  }
  return readdirSync(migrations, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(migrations, entry.name, "migration.sql")) && !done.has(entry.name))
    .map((entry) => entry.name)
    .sort();
}

/** Makes the copy if a migration is waiting. Gives back where it is, or null: nothing waiting, or no database yet. */
export async function copyBeforeChange({ file, folder, migrations = "prisma/migrations", now = new Date() }) {
  if (!file || !existsSync(file)) return null;
  const waiting = waitingMigrations(file, migrations);
  if (!waiting.length) return null;
  mkdirSync(folder, { recursive: true });
  const at = now.toISOString().slice(0, 16).replace("T", "-").replace(":", "");
  const name = `${path.basename(file).replace(/\.db$/i, "")}-${at}-before-${waiting[0].replace(/^\d+_/, "")}.db`;
  const partial = path.join(folder, `${name}.partial`);
  rmSync(partial, { force: true });
  // (SQLite's own backup: whole, while the site goes on using the database)
  const live = new Database(file, { readonly: true, fileMustExist: true });
  try {
    await live.backup(partial);
  } finally {
    live.close();
  }
  const copy = new Database(partial, { readonly: true });
  const said = copy.pragma("integrity_check", { simple: true });
  copy.close();
  if (said !== "ok") {
    rmSync(partial, { force: true });
    throw new Error(`the copy is damaged (${said})`);
  }
  renameSync(partial, path.join(folder, name));
  return path.join(folder, name);
}
