// The copy of the live database that `npm run live:build` makes before changing it (scripts/live-copy.mjs), against a
// temporary database and a made-up list of migrations. What must hold: a copy, whole and checked, only when a migration
// is waiting, named for it; none when nothing is waiting or there is no database; and it is among the copies deleted
// after a week (lib/site/backups.ts). The data is fictional.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import Database from "better-sqlite3";
import { afterAll, describe, expect, it } from "vitest";

const scratch = mkdtempSync(path.join(tmpdir(), "prosophic-live-copy-"));
afterAll(() => {
  try {
    rmSync(scratch, { recursive: true, force: true });
  } catch {
    /* Windows may still hold the database open for a moment: the temp folder is cleaned up by the system */
  }
});
const file = path.join(scratch, "site.db");
const migrations = path.join(scratch, "migrations");
const folder = path.join(scratch, "backups");
for (const name of ["20260101000000_first", "20260102000000_second", "20260103000000_third_change"]) {
  mkdirSync(path.join(migrations, name), { recursive: true });
  writeFileSync(path.join(migrations, name, "migration.sql"), "-- (made up)");
}
mkdirSync(path.join(migrations, "not_a_migration"));   // (no migration.sql in it)
const setup = new Database(file);
setup.exec("create table _prisma_migrations (migration_name text, finished_at datetime, rolled_back_at datetime); create table Thing (name text)");
const applied = setup.prepare("insert into _prisma_migrations values (?, ?, null)");
applied.run("20260101000000_first", new Date().toISOString());
applied.run("20260102000000_second", new Date().toISOString());
setup.prepare("insert into Thing values (?)").run("a lantern");
setup.close();
process.env.DATABASE_URL = `file:${file.replace(/\\/g, "/")}`;
process.env.STORAGE_DRIVER = "s3";   // (the uploads are not what this tests: with them elsewhere, only the database is copied)

const { copyBeforeChange, sqliteFile, waitingMigrations } = await import("../scripts/live-copy.mjs");
const { backUp } = await import("@/lib/site/backups");

describe("the copy made before the live database is changed", () => {
  it("is made when a migration is waiting, whole, and named for it", async () => {
    expect(waitingMigrations(file, migrations)).toEqual(["20260103000000_third_change"]);
    const copy = await copyBeforeChange({ file, folder, migrations });
    expect(path.basename(copy!)).toMatch(/^site-\d{4}-\d{2}-\d{2}-\d{4}-before-third_change\.db$/);
    const opened = new Database(copy!, { readonly: true, fileMustExist: true });
    expect(opened.pragma("integrity_check", { simple: true })).toBe("ok");
    expect(opened.prepare("select name from Thing").all()).toEqual([{ name: "a lantern" }]);
    opened.close();
  });

  it("is not made when nothing is waiting, or there is no database", async () => {
    const later = new Database(file);
    later.prepare("insert into _prisma_migrations values (?, ?, null)").run("20260103000000_third_change", new Date().toISOString());
    later.close();
    expect(await copyBeforeChange({ file, folder, migrations })).toBeNull();
    expect(await copyBeforeChange({ file: path.join(scratch, "none.db"), folder, migrations })).toBeNull();
    expect(sqliteFile("file:./live.db")).toBe("./live.db");
    expect(sqliteFile("postgresql://db.example.test/prosophic")).toBeNull();
  });

  it("goes after a week, with the daily copies", async () => {
    const { made, deleted } = await backUp(new Date(Date.now() + 8 * 24 * 3_600_000), folder);
    expect(made).toMatch(/^site-\d{4}-\d{2}-\d{2}-\d{4}\.db$/);
    expect(deleted).toEqual([expect.stringMatching(/^site-\d{4}-\d{2}-\d{2}-\d{4}-before-third_change\.db$/)]);
  });
});
