// One Postgres for the whole test run (the same major version as Supabase's, from node_modules: embedded-postgres), on
// this computer, gone when the run ends. A database built from the migrations (supabase/migrations) is the template
// from which each test file gets a fresh, empty copy of its own (tests/helpers/test-db.ts, `withTestDatabase`).
// vitest.config.mts runs this before the first test file.
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

import EmbeddedPostgres from "embedded-postgres";
import type { TestProject } from "vitest/node";

import { migrate } from "../../scripts/lib/postgres.mjs";
import { TEMPLATE, TEST_PASSWORD } from "./postgres-names";

declare module "vitest" {
  export interface ProvidedContext {
    /** The run's Postgres, without a database: "postgresql://postgres:…@127.0.0.1:<port>". */
    postgres: string;
  }
}

/** A port nothing is listening on. */
function freePort(): Promise<number> {
  return new Promise((found, failed) => {
    const probe = createServer();
    probe.once("error", failed);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => found(port));
    });
  });
}

export default async function setup(project: TestProject) {
  // (embedded-postgres's exit hook, async-exit-hook, ends the process with 0 when the run finishes, which would hide
  // the failure vitest has set: a run with a failed test has to exit as failed, here and on GitHub)
  process.prependOnceListener("beforeExit", () => {
    const failed = process.exitCode;
    if (failed) process.once("exit", () => { process.exitCode = failed; });
  });
  const folder = mkdtempSync(path.join(tmpdir(), "prosophic-tests-pg-"));
  const port = await freePort();
  const server = new EmbeddedPostgres({
    databaseDir: folder,
    user: "postgres",
    password: TEST_PASSWORD,
    port,
    persistent: false,
    // (text sorted and compared as Supabase does, whatever this computer's own language)
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
  });
  await server.initialise();
  await server.start();
  const base = `postgresql://postgres:${TEST_PASSWORD}@127.0.0.1:${port}`;
  await server.createDatabase(TEMPLATE);
  await migrate(`${base}/${TEMPLATE}`);
  project.provide("postgres", base);
  return async () => {
    await server.stop();
    rmSync(folder, { recursive: true, force: true });
  };
}
