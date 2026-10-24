// A copy of the live database before `npm run live:build` changes it (scripts/live.mjs): when a migration is waiting to
// be applied, every table's rows (scripts/lib/postgres.mjs, dumpDatabase), read back and counted, in the backups
// folder, named for the change it comes before (`database-2026-10-23-1902-before-baseline.json.gz`). It is deleted
// after a week with the daily copies (src/lib/site/backups.ts). `npm run db:restore -- <file>` puts one back.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

import pg from "pg";

import { clientConfig, dumpDatabase, migrationFiles } from "./lib/postgres.mjs";

/** The migrations not yet applied to the database at `url`, oldest first. */
export async function waitingMigrations(url, folder) {
  const client = new pg.Client(clientConfig(url));
  await client.connect();
  let done = new Set();
  try {
    // (no record of migrations yet: all of them are waiting)
    const { rows } = await client.query("SELECT version FROM supabase_migrations.schema_migrations").catch(() => ({ rows: [] }));
    done = new Set(rows.map((row) => row.version));
  } finally {
    await client.end();
  }
  return migrationFiles(folder).filter((migration) => !done.has(migration.version));
}

/** Writes a copy (every table's rows, gzipped JSON) and keeps it only once it reads back whole. Gives back its path. */
export function writeCopy(copy, folder, name) {
  mkdirSync(folder, { recursive: true });
  const partial = path.join(folder, `${name}.partial`);
  rmSync(partial, { force: true });
  writeFileSync(partial, gzipSync(JSON.stringify(copy)));
  const back = JSON.parse(gunzipSync(readFileSync(partial)).toString("utf8"));
  for (const [table, rows] of Object.entries(copy.tables)) {
    if (back.tables?.[table]?.length !== rows.length) {
      rmSync(partial, { force: true });
      throw new Error(`the copy is damaged (${table})`);
    }
  }
  renameSync(partial, path.join(folder, name));
  return path.join(folder, name);
}

/** Makes the copy if a migration is waiting. Gives back where it is, or null: nothing waiting, or nothing in it yet. */
export async function copyBeforeChange({ url, folder, migrations, now = new Date() }) {
  const waiting = await waitingMigrations(url, migrations);
  if (!waiting.length) return null;
  const copy = await dumpDatabase(url);
  if (!Object.values(copy.tables).some((rows) => rows.length)) return null;
  const at = now.toISOString().slice(0, 16).replace("T", "-").replace(":", "");
  return writeCopy(copy, folder, `database-${at}-before-${waiting[0].name}.json.gz`);
}
