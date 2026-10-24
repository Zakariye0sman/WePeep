// A Postgres on this computer, for development (the live site's database is Supabase's: the owner, 23 October 2026).
// The same major version as Supabase's, run from node_modules (embedded-postgres), with its data in .postgres/ (not
// committed), on port 54329, reachable from this computer only. On its first start it makes the databases
// prosophic_dev (npm run dev) and prosophic_live (the live site's, while its data is on this computer rather than
// Supabase's). Each time, it brings the development one up to date with the migrations (supabase/migrations,
// scripts/lib/postgres.mjs); the live one is changed only by `npm run live:build`, which copies it first. The live
// site and the app preview start it themselves when their address is this one (`ensureLocal`). The browser tests and
// the unit tests start Postgres servers of their own.
//
//   npm run db:local      (keeps it running; Ctrl+C stops it)
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";

import { migrate } from "./lib/postgres.mjs";

export const LOCAL_PORT = 54329;
export const LOCAL_PASSWORD = "postgres";
export const LOCAL_DATABASES = ["prosophic_dev", "prosophic_live"];
export const localAddress = (database) => `postgresql://postgres:${LOCAL_PASSWORD}@127.0.0.1:${LOCAL_PORT}/${database}`;

/** Starts the Postgres in .postgres/ (made on the first start), with its databases up to date. Returns its stop. */
export async function startLocal({ log = console.log } = {}) {
  const folder = path.join(process.cwd(), ".postgres");
  const server = new EmbeddedPostgres({
    databaseDir: folder,
    user: "postgres",
    password: LOCAL_PASSWORD,
    port: LOCAL_PORT,
    persistent: true,
    // (text sorted and compared as Supabase does, whatever this computer's own language)
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
  });
  if (!existsSync(path.join(folder, "PG_VERSION"))) await server.initialise();
  await server.start();
  const admin = new pg.Client({ connectionString: localAddress("postgres") });
  await admin.connect();
  try {
    const there = new Set((await admin.query("SELECT datname FROM pg_database")).rows.map((row) => row.datname));
    for (const name of LOCAL_DATABASES) if (!there.has(name)) await admin.query(`CREATE DATABASE "${name}"`);
  } finally {
    await admin.end();
  }
  await migrate(localAddress("prosophic_dev"), { log: (line) => log(`prosophic_dev: ${line}`) });
  return () => server.stop();
}

/** Whether this address is the Postgres that startLocal starts. */
export function isLocalAddress(url) {
  try {
    const address = new URL(url);
    return ["localhost", "127.0.0.1", "[::1]"].includes(address.hostname) && Number(address.port) === LOCAL_PORT;
  } catch {
    return false;
  }
}

/**
 * Starts the local Postgres if the address is its own and nothing answers there yet; gives back what stops it (nothing,
 * when another process already runs it, or the address is somewhere else: Supabase's).
 */
export async function ensureLocal(url, options) {
  if (!isLocalAddress(url)) return async () => {};
  const probe = new pg.Client({ connectionString: localAddress("postgres"), connectionTimeoutMillis: 1500 });
  try {
    await probe.connect();
    await probe.end();
    return async () => {};
  } catch {
    return startLocal(options);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stop = await startLocal();
  console.log(`Postgres for development: ${localAddress("prosophic_dev")}  (Ctrl+C to stop)`);
  const end = async () => {
    await stop();
    process.exit(0);
  };
  process.on("SIGINT", end);
  process.on("SIGTERM", end);
}
