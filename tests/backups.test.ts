// The day's copy of the database, against a real (temporary) database and a temporary folder. What must hold: a copy is
// made, whole, with what the database held, and never left half-made; not a second one the same day, another a day
// later; every copy of this database in the folder (daily, or made by hand before a change) goes after a week, and
// nothing else there does; nothing is made where no folder is named, or of a database that is not a file. The people
// are fictional.
import { existsSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import Database from "better-sqlite3";
import { afterAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

const file = withTestDatabase();
const { db } = await import("@/lib/db");
const { BACKUP_KEPT_DAYS, backupDatabase, databaseFile } = await import("@/lib/backups");

const folder = mkdtempSync(path.join(tmpdir(), "prosophic-backups-"));
afterAll(() => {
  try {
    rmSync(folder, { recursive: true, force: true });
  } catch {
    /* Windows may still hold a file for a moment: the temp folder is cleaned up by the system */
  }
});
const HOUR = 3_600_000;
const base = path.basename(file, ".db");
const inFolder = () => readdirSync(folder).sort();

describe("the day's copy of the database", () => {
  it("is made whole, with what the database holds", async () => {
    await db.user.create({ data: { email: "keeper@example.test", username: "night_keeper" } });
    const { made, deleted } = await backupDatabase(new Date(), folder);
    expect(made).toMatch(new RegExp(`^${base}-\\d{4}-\\d{2}-\\d{2}-\\d{4}\\.db$`));
    expect(deleted).toEqual([]);
    expect(inFolder()).toEqual([made]);   // (no half-made copy left beside it)
    const copy = new Database(path.join(folder, made!), { readonly: true, fileMustExist: true });
    expect(copy.prepare("pragma integrity_check").get()).toEqual({ integrity_check: "ok" });
    expect(copy.prepare("select username from User").all()).toEqual([{ username: "night_keeper" }]);
    copy.close();
  });

  it("is made once a day", async () => {
    expect((await backupDatabase(new Date(Date.now() + 2 * HOUR), folder)).made).toBeNull();
    expect((await backupDatabase(new Date(Date.now() + 25 * HOUR), folder)).made).not.toBeNull();
    expect(inFolder()).toHaveLength(2);
  });

  it(`goes after ${BACKUP_KEPT_DAYS} days, with the copies made before a change, and nothing else in the folder does`, async () => {
    const aged = (name: string, days: number) => {
      writeFileSync(path.join(folder, name), "");
      const when = (Date.now() - days * 24 * HOUR) / 1000;
      utimesSync(path.join(folder, name), when, when);
      return name;
    };
    const gone = [aged(`${base}-2026-01-01-0300.db`, BACKUP_KEPT_DAYS + 1), aged(`${base}-2026-01-02-before-a-change.db`, BACKUP_KEPT_DAYS + 0.5), aged(`${base}-2026-01-03-0300.db.partial`, 2)];
    const kept = [aged(`${base}-2026-01-08-0300.db`, BACKUP_KEPT_DAYS - 1), aged("other-2026-01-01-0300.db", 30), aged("notes.txt", 30)];
    const { made, deleted } = await backupDatabase(new Date(), folder);
    expect(made).toBeNull();   // (there is one from today)
    expect(deleted.sort()).toEqual(gone.sort());
    for (const name of kept) expect(existsSync(path.join(folder, name))).toBe(true);
  });

  it("is not made where no folder is named, or of a database that is not a file", async () => {
    expect(await backupDatabase(new Date(), "")).toEqual({ made: null, deleted: [] });
    expect(databaseFile("postgresql://db.example.test/prosophic")).toBeNull();
    expect(databaseFile("file:./live.db")).toBe("./live.db");
  });
});
