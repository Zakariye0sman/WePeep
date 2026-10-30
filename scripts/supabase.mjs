// Moving the live database to Supabase (the owner, 23 October 2026: "Move the database"; 30 October 2026: "connect to
// supabase for operations", so that this computer, which has little memory, no longer runs a database for the site).
//
//   npm run db:supabase -- check   connects, and says what is there: tables, migrations applied, rows (nothing secret)
//   npm run db:supabase -- move    the whole move, in order, stopping at the first thing that is not right:
//                                    1. the database must be empty, or Prosophic's own (its migrations recorded);
//                                    2. it is brought up to date with the migrations (supabase/migrations);
//                                    3. the live database on this computer is copied (to backups/ first, then into it),
//                                       unless it holds data already, and the rows are counted on both sides;
//                                    4. the live site is pointed at it (.env.production.local: DATABASE_URL, the old
//                                       address kept as LOCAL_DATABASE_URL).
//                                  Then: npm run live:build, and npm run live:restart.
//
// The address: Supabase's direct one for the project (db.ecbuedmudhlsjxjknont.supabase.co, port 5432, user and database
// postgres; SUPABASE_DB_HOST, SUPABASE_DB_PORT, SUPABASE_DB_USER and SUPABASE_DB_NAME can say otherwise), with the
// password from .env.production.local (SUPABASE_DB_PASSWORD), or the whole address in SUPABASE_DB_URL there. The
// password is never printed, and written nowhere but that file.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import dotenv from "dotenv";
import pg from "pg";

import { clientConfig, dumpDatabase, loadTables, migrate, migrationFiles, onThisComputer } from "./lib/postgres.mjs";

const SETTINGS = ".env.production.local";
const PROJECT_HOST = "db.ecbuedmudhlsjxjknont.supabase.co";

function settings() {
  return existsSync(SETTINGS) ? dotenv.parse(readFileSync(SETTINGS, "utf8")) : {};
}

/** Supabase's address, or null with what is missing said. */
function supabaseAddress(kept) {
  if (kept.SUPABASE_DB_URL) return kept.SUPABASE_DB_URL;
  if (!kept.SUPABASE_DB_PASSWORD) return null;
  const host = kept.SUPABASE_DB_HOST || PROJECT_HOST;
  const port = kept.SUPABASE_DB_PORT || "5432";
  const user = encodeURIComponent(kept.SUPABASE_DB_USER || "postgres");
  const name = kept.SUPABASE_DB_NAME || "postgres";
  return `postgresql://${user}:${encodeURIComponent(kept.SUPABASE_DB_PASSWORD)}@${host}:${port}/${name}?sslmode=require`;
}

/** An address with its password taken out, for saying which database is meant. */
const shown = (url) => {
  const address = new URL(url);
  address.password = address.password ? "****" : "";
  address.search = "";
  return address.toString();
};

/** What is in a database: its tables in public with their rows, and the migrations recorded. */
async function whatIsThere(url) {
  const client = new pg.Client(clientConfig(url, { connectionTimeoutMillis: 15_000 }));
  await client.connect();
  try {
    const version = (await client.query("SHOW server_version")).rows[0].server_version;
    const tables = (await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name")).rows.map((row) => row.table_name);
    const recorded = (await client.query("SELECT to_regclass('supabase_migrations.schema_migrations') IS NOT NULL AS there")).rows[0].there
      ? (await client.query("SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version")).rows
      : [];
    const rows = {};
    for (const table of tables) rows[table] = Number((await client.query(`SELECT count(*) AS n FROM "${table}"`)).rows[0].n);
    return { version, tables, recorded, rows };
  } finally {
    await client.end();
  }
}

function missingPassword() {
  console.log(`Supabase's password is not set yet. Open ${SETTINGS} in this folder and put it between the quotes on the line`);
  console.log('  SUPABASE_DB_PASSWORD=""');
  console.log("(Supabase: Project settings, Database, Database password; \"Reset database password\" makes a new one.)");
  console.log("Then run this again. The password stays in that file, which is never committed.");
  process.exitCode = 1;
}

async function check() {
  const url = supabaseAddress(settings());
  if (!url) return missingPassword();
  console.log(`Connecting to ${shown(url)} ...`);
  const there = await whatIsThere(url);
  const ours = new Set(migrationFiles().map((one) => one.version));
  const recordedOurs = there.recorded.filter((one) => ours.has(one.version)).length;
  const total = Object.values(there.rows).reduce((sum, count) => sum + count, 0);
  console.log(`Connected: Postgres ${there.version}.`);
  console.log(`Tables in public: ${there.tables.length}${there.tables.length ? ` (${total} rows in all)` : ""}.`);
  console.log(`Migrations recorded: ${there.recorded.length}, of which Prosophic's: ${recordedOurs} of ${ours.size}.`);
  const strangers = there.recorded.filter((one) => !ours.has(one.version));
  if (strangers.length) console.log(`Migrations recorded that are not Prosophic's: ${strangers.map((one) => `${one.version}_${one.name}`).join(", ")}`);
  return { url, there, ours, strangers };
}

async function move() {
  const kept = settings();
  const found = await check();
  if (!found) return;
  const { url, there, strangers } = found;
  // 1. empty, or Prosophic's own
  if (strangers.length || (there.tables.length && there.recorded.length === 0)) {
    console.log("It holds things Prosophic did not put there, so nothing was changed. Look at it in Supabase first.");
    process.exitCode = 1;
    return;
  }
  // 2. up to date
  const applied = await migrate(url, { log: (line) => console.log(`Supabase: ${line}`) });
  if (!applied.length) console.log("Supabase: up to date with the migrations.");
  // 3. the live data, copied in once
  const source = kept.LOCAL_DATABASE_URL || kept.DATABASE_URL;
  const after = await whatIsThere(url);
  const filled = Object.entries(after.rows).filter(([, count]) => count > 0);
  if (filled.length) {
    console.log(`Supabase already holds data (${filled.map(([table, count]) => `${table}: ${count}`).join(", ")}), so nothing was copied into it.`);
  } else if (source && onThisComputer(source)) {
    const { ensureLocal } = await import("./local-db.mjs");
    const stop = await ensureLocal(source);
    try {
      await migrate(source, { log: (line) => console.log(`The live database on this computer: ${line}`) });
      const copy = await dumpDatabase(source);
      const { writeCopy } = await import("./live-copy.mjs");
      console.log(`A copy of it first: ${writeCopy(copy, kept.BACKUPS_DIR || "backups", `database-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, (mark) => (mark === "T" ? "-" : mark === ":" ? "" : "-"))}-before-supabase.json.gz`)}`);
      const counts = await loadTables(url, copy.tables);
      const now = await whatIsThere(url);
      const wrong = Object.entries(counts).filter(([table, count]) => now.rows[table] !== count);
      if (wrong.length) throw new Error(`the rows do not match after copying: ${wrong.map(([table]) => table).join(", ")}`);
      console.log(`Copied into Supabase: ${Object.values(counts).reduce((sum, count) => sum + count, 0)} rows in ${Object.keys(counts).length} tables, counted again there.`);
    } finally {
      await stop();
    }
  } else {
    console.log("There is no live database on this computer to copy: Supabase starts empty.");
  }
  // 4. the live site, pointed at it
  const text = readFileSync(SETTINGS, "utf8");
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((line) => /^DATABASE_URL\s*=/.test(line));
  const local = source && onThisComputer(source) ? source : null;
  const pointed = `DATABASE_URL="${url}"`;
  if (at >= 0) lines[at] = pointed;
  else lines.push(pointed);
  if (local && !lines.some((line) => /^LOCAL_DATABASE_URL\s*=/.test(line))) lines.push(`# (the live database on this computer, before it moved to Supabase on ${new Date().toISOString().slice(0, 10)})`, `LOCAL_DATABASE_URL="${local}"`);
  writeFileSync(SETTINGS, lines.join("\n"));
  console.log(`The live site now uses Supabase (${SETTINGS}: DATABASE_URL). Next: npm run live:build, then npm run live:restart.`);
}

const what = process.argv[2];
try {
  if (what === "check") await check();
  else if (what === "move") await move();
  else {
    console.log("Usage: npm run db:supabase -- check | move");
    process.exitCode = 1;
  }
} catch (error) {
  // (an error from the database names its host at most: never the password)
  console.error(`Supabase: ${error instanceof Error ? error.message.replace(/postgres(ql)?:\/\/[^\s]+/g, "[the address]") : error}`);
  process.exitCode = 1;
}
