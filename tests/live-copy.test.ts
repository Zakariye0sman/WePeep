// The copy of the live database that `npm run live:build` makes before changing it (scripts/live-copy.mjs), against a
// temporary database and a made-up list of migrations. What must hold: a copy, whole and checked, only when a migration
// is waiting, named for it; none when nothing is waiting or nothing is in the database yet; a damaged copy is never
// kept; and it is among the copies deleted after a week (lib/site/backups.ts). The data is fictional.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";

import { afterAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

const url = await withTestDatabase();
process.env.STORAGE_DRIVER = "s3";   // (the uploads are not what this tests: with them elsewhere, only the database is copied)
const scratch = mkdtempSync(path.join(tmpdir(), "prosophic-live-copy-"));
afterAll(() => {
  try {
    rmSync(scratch, { recursive: true, force: true });
  } catch {
    /* Windows may still hold a file for a moment: the temp folder is cleaned up by the system */
  }
});
const migrations = path.join(scratch, "migrations");
const folder = path.join(scratch, "backups");
mkdirSync(migrations, { recursive: true });
// (the template's own migration is recorded as applied; two made-up ones come after it)
const real = (await import("../scripts/lib/postgres.mjs")).migrationFiles();
for (const migration of real) writeFileSync(path.join(migrations, `${migration.version}_${migration.name}.sql`), "-- (already applied)");
writeFileSync(path.join(migrations, "29990101000000_third_change.sql"), "-- (made up)");
writeFileSync(path.join(migrations, "not_a_migration.txt"), "");

const { db } = await import("@/lib/db");
const { copyBeforeChange, waitingMigrations, writeCopy } = await import("../scripts/live-copy.mjs");
const { backUp } = await import("@/lib/site/backups");

describe("the copy made before the live database is changed", () => {
  it("is not made when the database has nothing in it yet", async () => {
    expect((await waitingMigrations(url, migrations)).map((migration) => migration.name)).toEqual(["third_change"]);
    expect(await copyBeforeChange({ url, folder, migrations })).toBeNull();
  });

  it("is made when a migration is waiting, whole, and named for it", async () => {
    await db.user.create({ data: { email: "lantern@example.test", username: "a_lantern" } });
    const copy = await copyBeforeChange({ url, folder, migrations });
    expect(path.basename(copy!)).toMatch(/^database-\d{4}-\d{2}-\d{2}-\d{4}-before-third_change\.json\.gz$/);
    const opened = JSON.parse(gunzipSync(readFileSync(copy!)).toString("utf8")) as { tables: Record<string, { username: string }[]> };
    expect(opened.tables.User.map((row) => row.username)).toEqual(["a_lantern"]);
  });

  it("is not made when nothing is waiting", async () => {
    writeFileSync(path.join(migrations, "29990101000000_third_change.sql"), "-- (made up)");
    const { default: pg } = await import("pg");
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    await client.query("INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ('29990101000000', 'third_change')");
    await client.end();
    expect(await waitingMigrations(url, migrations)).toEqual([]);
    expect(await copyBeforeChange({ url, folder, migrations })).toBeNull();
  });

  it("is never kept damaged", () => {
    // (a copy that does not read back as what was written: a table's rows missing)
    const whole = { made: new Date().toISOString(), tables: { User: [{ id: "a" }, { id: "b" }] } };
    const kept = writeCopy(whole, folder, "database-2026-01-01-0300-before-test.json.gz");
    expect(kept).toBe(path.join(folder, "database-2026-01-01-0300-before-test.json.gz"));
    expect(() => writeCopy({ made: whole.made, tables: { User: Object.assign([{ id: "a" }], { toJSON: () => [] }) } }, folder, "database-2026-01-02-0300.json.gz")).toThrow(/damaged/);
    expect(() => readFileSync(path.join(folder, "database-2026-01-02-0300.json.gz"))).toThrow();
    expect(() => readFileSync(path.join(folder, "database-2026-01-02-0300.json.gz.partial"))).toThrow();
  });

  it("goes after a week, with the daily copies", async () => {
    const { made, deleted } = await backUp(new Date(Date.now() + 8 * 24 * 3_600_000), folder);
    expect(made).toMatch(/^database-\d{4}-\d{2}-\d{2}-\d{4}\.json\.gz$/);
    expect(deleted.some((name) => /-before-third_change\.json\.gz$/.test(name))).toBe(true);   // (a week and a day on, it goes)
  });
});
