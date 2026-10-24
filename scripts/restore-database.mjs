// A copy of the database (from the backups folder: a daily one, or one made before a change) put back into a database
// that has been migrated and is empty: every table's rows, in one transaction (scripts/lib/postgres.mjs, loadTables).
// It refuses a database that has anything in it: put a copy back into a fresh one, then point the site at it.
//
//   node scripts/restore-database.mjs <copy, .json.gz> [<Postgres address>]      (the address: DATABASE_URL by default)
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

import pg from "pg";

import { clientConfig, loadTables, tableOrder } from "./lib/postgres.mjs";

const [file, given] = process.argv.slice(2);
const url = given || process.env.DATABASE_URL;
if (!file || !url) {
  console.error("node scripts/restore-database.mjs <copy, .json.gz> [<Postgres address>]");
  process.exit(1);
}
const copy = JSON.parse(gunzipSync(readFileSync(file)).toString("utf8"));
const client = new pg.Client(clientConfig(url));
await client.connect();
try {
  const { order } = await tableOrder(client);
  if (!order.length) throw new Error("The database has no tables: migrate it first (npm run db:migrate).");
  for (const table of order) {
    const { rows } = await client.query(`SELECT 1 FROM "${table}" LIMIT 1`);
    if (rows.length) throw new Error(`The database is not empty (${table} has rows): put the copy back into a fresh one.`);
  }
} finally {
  await client.end();
}
const counts = await loadTables(url, copy.tables);
console.log(`Put back the copy made ${copy.made}:`);
for (const [table, n] of Object.entries(counts)) console.log(`  ${table}: ${n}`);
