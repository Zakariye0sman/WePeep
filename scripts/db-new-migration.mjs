// A new migration, after a change to the data model (prisma/schema.prisma): the SQL that takes a database from the
// migrations there are to the schema as it is now, written as supabase/migrations/<version>_<name>.sql. It is worked
// out against a database on this computer made from the migrations for the purpose (then deleted), so nothing else is
// touched. Read it before committing: it is what Supabase (or `npm run live:build`) will run on the live database.
//
//   npm run db:new-migration -- <name, like add_story_views>
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import EmbeddedPostgres from "embedded-postgres";

import { migrate } from "./lib/postgres.mjs";

const name = process.argv[2];
if (!name || !/^[a-z0-9_]+$/.test(name)) {
  console.error("npm run db:new-migration -- <name: small letters, digits and _, like add_story_views>");
  process.exit(1);
}
const folder = mkdtempSync(path.join(tmpdir(), "prosophic-new-migration-"));
const port = 55450;
const server = new EmbeddedPostgres({ databaseDir: folder, user: "postgres", password: "migration", port, persistent: false, initdbFlags: ["--encoding=UTF8", "--locale=C"], onLog: () => {} });
await server.initialise();
await server.start();
try {
  await server.createDatabase("prosophic_as_migrated");
  const url = `postgresql://postgres:migration@127.0.0.1:${port}/prosophic_as_migrated`;
  await migrate(url);
  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  // (Prisma reads the database to compare from its config, prisma.config.ts: DATABASE_URL)
  const sql = execFileSync(npx, ["prisma", "migrate", "diff", "--from-config-datasource", "--to-schema", "prisma/schema.prisma", "--script"], { encoding: "utf8", shell: process.platform === "win32", env: { ...process.env, DATABASE_URL: url } });
  if (!sql.trim() || /^-- This is an empty migration/m.test(sql)) {
    console.log("The schema and the migrations agree: nothing to add.");
  } else {
    const version = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
    const file = path.join("supabase", "migrations", `${version}_${name}.sql`);
    // (a new table is closed to Supabase's Data API, as all the others are: the baseline says why)
    const tables = [...sql.matchAll(/CREATE TABLE "([^"]+)"/g)].map((found) => found[1]);
    const closed = tables.map((table) => `ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;\n`).join("");
    writeFileSync(file, `${sql.trimEnd()}\n${closed ? `\n${closed}` : ""}`);
    console.log(`Written: ${file}. Read it before committing.`);
  }
} finally {
  await server.stop();
  rmSync(folder, { recursive: true, force: true });
}
