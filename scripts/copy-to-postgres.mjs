// The data of a SQLite database (Prosophic's until 23 October 2026: live.db) copied into a Postgres one that has been
// migrated and is empty (the owner, 23 October 2026: the data moves to Supabase). Each value becomes what its Postgres
// column holds: SQLite's 0 and 1 become false and true, its dates (written as text) stay as they are, its JSON
// (written as text) is read as JSON. Everything goes in in one transaction: all of it, or none. Tables the new
// database does not have (Prisma's own record of its SQLite migrations) are left out.
//
//   node scripts/copy-to-postgres.mjs <SQLite file> <Postgres address>
import path from "node:path";
import { fileURLToPath } from "node:url";

import Database from "better-sqlite3";
import pg from "pg";

import { clientConfig, loadTables } from "./lib/postgres.mjs";

/** A SQLite value as the Postgres column of type `type` (information_schema's data_type) takes it. */
export function convert(value, type) {
  if (value === null || value === undefined) return null;
  if (type === "boolean") return value === 1 || value === true || value === "1" || value === "true";
  if (type.startsWith("timestamp")) return typeof value === "number" ? new Date(value).toISOString() : value;
  if (type === "jsonb" || type === "json") {
    if (typeof value !== "string") return value;
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  if (type === "bytea") return Buffer.isBuffer(value) ? `\\x${value.toString("hex")}` : value;
  if (typeof value === "bigint") return value.toString();
  return value;
}

/** Copies every table of the SQLite file into the Postgres database at `url`. Returns how many rows each table got. */
export async function copySqlite(file, url) {
  const client = new pg.Client(clientConfig(url));
  await client.connect();
  let found;
  try {
    found = (await client.query("SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public'")).rows;
  } finally {
    await client.end();
  }
  const columns = {};
  for (const { table_name: table, column_name: column, data_type: type } of found) (columns[table] ??= {})[column] = type;
  const sqlite = new Database(file, { readonly: true, fileMustExist: true });
  const tables = {};
  try {
    for (const { name } of sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()) {
      if (name.startsWith("_") || name.startsWith("sqlite_") || !columns[name]) continue;
      const rows = sqlite.prepare(`SELECT * FROM "${name}"`).all();
      if (!rows.length) continue;
      tables[name] = rows.map((row) => Object.fromEntries(Object.entries(row).filter(([column]) => columns[name][column]).map(([column, value]) => [column, convert(value, columns[name][column])])));
    }
  } finally {
    sqlite.close();
  }
  return loadTables(url, tables);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [file, url] = process.argv.slice(2);
  if (!file || !url) {
    console.error("node scripts/copy-to-postgres.mjs <SQLite file> <Postgres address>");
    process.exit(1);
  }
  const counts = await copySqlite(file, url);
  console.log(Object.keys(counts).length ? Object.entries(counts).map(([table, n]) => `${table}: ${n}`).join("\n") : "Nothing to copy.");
}
