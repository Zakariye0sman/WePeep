// Postgres, for the scripts: how to connect to a database at an address, and bringing it up to date with the
// migrations (supabase/migrations). The site's own connection is src/lib/db.ts, which connects the same way.
//
// Encryption: a database on this computer (localhost, 127.0.0.1) is reached without it; any other (Supabase's) only
// encrypted. Supabase's certificate is signed by Supabase's own authority, which is not among the ones Node knows: give
// its certificate (Database settings in Supabase, "SSL configuration", downloaded) in DATABASE_SSL_CA to have the server
// checked as well; without it the connection is encrypted but the server is not checked (as "sslmode=require" is).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import pg from "pg";

/** Whether an address is a database on this computer. */
export function onThisComputer(url) {
  const host = new URL(url).hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

/** The settings for node-postgres to connect to the database at `url` (its own "sslmode" is replaced by these). */
export function clientConfig(url, more = {}) {
  const address = new URL(url);
  address.searchParams.delete("sslmode");
  const ca = process.env.DATABASE_SSL_CA;
  const ssl = onThisComputer(url) ? false : ca ? { ca: readFileSync(ca, "utf8") } : { rejectUnauthorized: false };
  return { connectionString: address.toString(), ssl, ...more };
}

/** The migrations, oldest first: supabase/migrations/<14-digit version>_<name>.sql, as Supabase names them. */
export function migrationFiles(folder = path.join(process.cwd(), "supabase", "migrations")) {
  let names = [];
  try {
    names = readdirSync(folder);
  } catch {
    return [];
  }
  return names
    .filter((name) => /^\d{14}_[\w-]+\.sql$/.test(name))
    .sort()
    .map((name) => ({ version: name.slice(0, 14), name: name.slice(15, -4), file: path.join(folder, name) }));
}

/**
 * Applies to the database at `url` each migration it has not had, in order, each in a transaction of its own, and
 * records it in supabase_migrations.schema_migrations, the table in which Supabase (its CLI, and its GitHub integration
 * with "Deploy to production" on) records what it has applied: so neither ever applies one twice. Returns the files
 * applied.
 */
export async function migrate(url, { folder, log = () => {} } = {}) {
  const client = new pg.Client(clientConfig(url));
  await client.connect();
  try {
    await client.query("CREATE SCHEMA IF NOT EXISTS supabase_migrations");
    await client.query("CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (version text NOT NULL PRIMARY KEY, statements text[], name text)");
    const done = new Set((await client.query("SELECT version FROM supabase_migrations.schema_migrations")).rows.map((row) => row.version));
    const applied = [];
    for (const migration of migrationFiles(folder)) {
      if (done.has(migration.version)) continue;
      const sql = readFileSync(migration.file, "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ($1, $2, $3)", [migration.version, migration.name, [sql]]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw new Error(`${path.basename(migration.file)}: ${error instanceof Error ? error.message : error}`);
      }
      log(`applied ${path.basename(migration.file)}`);
      applied.push(migration.file);
    }
    return applied;
  } finally {
    await client.end();
  }
}

// ---------------------------------------------------------------- copies of every table

/**
 * The tables of the public schema in the order to fill them: each after the tables it points to. A loop of pointers
 * between tables (a person's pinned post points to a post, which points to its author) is broken at a pointer that may
 * be empty: such a column is filled in afterwards (`later`). A table pointing to itself (a reply to a post) needs
 * nothing: its rows go in in one statement, checked at its end.
 */
export async function tableOrder(client) {
  const tables = (await client.query("SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY 1")).rows.map((row) => row.name);
  const links = (await client.query(`
    SELECT child.relname AS child, parent.relname AS parent, a.attname AS column, NOT a.attnotnull AS optional
    FROM pg_constraint k
    JOIN pg_class child ON child.oid = k.conrelid
    JOIN pg_class parent ON parent.oid = k.confrelid
    JOIN pg_namespace n ON n.oid = child.relnamespace
    JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
    WHERE k.contype = 'f' AND n.nspname = 'public' AND child.relname <> parent.relname`)).rows;
  const later = [];
  let open = links.slice();
  const order = [];
  const left = new Set(tables);
  while (left.size) {
    const ready = [...left].filter((table) => !open.some((link) => link.child === table && left.has(link.parent)));
    if (ready.length) {
      for (const table of ready.sort()) {
        order.push(table);
        left.delete(table);
      }
      continue;
    }
    // a loop: put off one pointer in it that may be empty
    const breakable = open.find((link) => left.has(link.child) && left.has(link.parent) && link.optional);
    if (!breakable) throw new Error(`the tables ${[...left].join(", ")} point to each other with no pointer that may be empty`);
    later.push({ table: breakable.child, column: breakable.column });
    open = open.filter((link) => link !== breakable);
  }
  return { order, later };
}

/** Every table's rows, as JSON: { made, tables: { Table: [row, ...] } } (dates as text, JSON as JSON). */
export async function dumpDatabase(url) {
  const client = new pg.Client(clientConfig(url));
  await client.connect();
  try {
    const { order } = await tableOrder(client);
    const tables = {};
    for (const table of order) {
      const { rows } = await client.query(`SELECT coalesce(json_agg(t), '[]'::json) AS rows FROM "${table}" t`);
      tables[table] = rows[0].rows;
    }
    return { made: new Date().toISOString(), tables };
  } finally {
    await client.end();
  }
}

/**
 * Fills the tables of the (migrated, empty) database at `url` with `tables` ({ Table: [row, ...] }, as dumpDatabase
 * gives them), in an order their pointers allow, all in one transaction: all of it goes in, or none. A column the
 * rows do not have (one added since they were copied) takes its default. Returns how many rows went into each table.
 */
export async function loadTables(url, tables) {
  const client = new pg.Client(clientConfig(url));
  await client.connect();
  try {
    const { order, later } = await tableOrder(client);
    const unknown = Object.keys(tables).filter((name) => !order.includes(name));
    if (unknown.length) throw new Error(`no such tables in the database: ${unknown.join(", ")}`);
    const keys = {};
    for (const table of order) {
      keys[table] = (await client.query(`SELECT a.attname AS column FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey) WHERE i.indrelid = $1::regclass AND i.indisprimary`, [`"${table}"`])).rows.map((row) => row.column);
    }
    const columnsOf = {};
    for (const { table_name: table, column_name: column } of (await client.query("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'")).rows) (columnsOf[table] ??= new Set()).add(column);
    await client.query("BEGIN");
    const counts = {};
    const afterwards = [];
    for (const table of order) {
      const rows = tables[table] ?? [];
      if (!rows.length) continue;
      const putOff = later.filter((one) => one.table === table).map((one) => one.column);
      const first = putOff.length ? rows.map((row) => Object.fromEntries(Object.entries(row).map(([column, value]) => [column, putOff.includes(column) ? null : value]))) : rows;
      const columns = [...new Set(first.flatMap((row) => Object.keys(row)))].filter((column) => columnsOf[table].has(column)).map((column) => `"${column}"`).join(", ");
      for (let at = 0; at < first.length; at += 500) {
        await client.query(`INSERT INTO "${table}" (${columns}) SELECT ${columns} FROM json_populate_recordset(NULL::"${table}", $1::json)`, [JSON.stringify(first.slice(at, at + 500))]);
      }
      for (const column of putOff) for (const row of rows) if (row[column] !== null && row[column] !== undefined) afterwards.push({ table, column, row });
      counts[table] = rows.length;
    }
    for (const { table, column, row } of afterwards) {
      const key = keys[table];
      const where = key.map((name, index) => `"${name}" = $${index + 2}`).join(" AND ");
      await client.query(`UPDATE "${table}" SET "${column}" = $1 WHERE ${where}`, [row[column], ...key.map((name) => row[name])]);
    }
    await client.query("COMMIT");
    return counts;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}
