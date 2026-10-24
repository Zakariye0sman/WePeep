// A fresh, empty database for a test file: a copy of the template that the run's own Postgres made from the migrations
// (tests/helpers/postgres.ts). Call `await withTestDatabase()` at the top of the file, BEFORE importing anything that
// imports "@/lib/db", then import those modules with `await import(...)` so they connect to it. The copy is dropped
// when the file's tests are done.
import { randomBytes } from "node:crypto";

import pg from "pg";
import { afterAll, inject } from "vitest";

import { TEMPLATE } from "./postgres-names";

/** Runs one statement on the run's Postgres itself (not on a test file's database). */
async function onServer(base: string, sql: string) {
  const client = new pg.Client({ connectionString: `${base}/postgres` });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

export async function withTestDatabase(): Promise<string> {
  const base = inject("postgres");
  const name = `test_${randomBytes(6).toString("hex")}`;
  // (two files copying the template at the same moment: Postgres may say it is busy for an instant; try again)
  for (let attempt = 1; ; attempt += 1) {
    try {
      await onServer(base, `CREATE DATABASE "${name}" TEMPLATE "${TEMPLATE}"`);
      break;
    } catch (error) {
      if ((error as { code?: string }).code !== "55006" || attempt === 20) throw error;
      await new Promise((wait) => setTimeout(wait, 100 * attempt));
    }
  }
  const url = `${base}/${name}`;
  process.env.DATABASE_URL = url;
  process.env.DATABASE_POOL_MAX = "4";
  process.env.FACTCHECK_PROVIDER = "none";   // no test ever calls an outside AI service
  afterAll(async () => {
    // (the file's own connection first: lib/db.ts keeps it on globalThis outside production)
    await (globalThis as { prosophicDb?: { $disconnect(): Promise<void> } }).prosophicDb?.$disconnect().catch(() => {});
    await onServer(base, `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`).catch(() => {});
  });
  return url;
}
