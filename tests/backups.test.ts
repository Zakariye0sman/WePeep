// The day's copies of the database and the uploads, against a real (temporary) database and temporary folders. What
// must hold: the database is copied whole, with what it held, and never left half-made; every finished upload is in the
// day's folder and stays there after the site deletes it, and a video still waiting to have its faces blurred is never
// copied; not a second time the same day, again a day later; every copy in the folder (daily, made by hand before a
// change, or of the uploads) goes after a week, and nothing else there does; nothing is made where no folder is named,
// or of a database that is not a file. The people and files are fictional.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import Database from "better-sqlite3";
import { afterAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

const file = withTestDatabase();
const uploads = mkdtempSync(path.join(tmpdir(), "prosophic-uploads-"));
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = uploads;
const { db } = await import("@/lib/db");
const { BACKUP_KEPT_DAYS, backUp, databaseFile } = await import("@/lib/site/backups");

const folder = mkdtempSync(path.join(tmpdir(), "prosophic-backups-"));
afterAll(() => {
  for (const made of [folder, uploads]) {
    try {
      rmSync(made, { recursive: true, force: true });
    } catch {
      /* Windows may still hold a file for a moment: the temp folder is cleaned up by the system */
    }
  }
});
const HOUR = 3_600_000;
const base = path.basename(file, ".db");
const inFolder = () => readdirSync(folder).sort();

/** A file in the uploads, and its row. */
async function upload(key: string, status: "READY" | "PROCESSING", words: string | null, uploaderId: string) {
  if (words !== null) {
    mkdirSync(path.dirname(path.join(uploads, key)), { recursive: true });
    writeFileSync(path.join(uploads, key), words);
  }
  await db.mediaAsset.create({ data: { uploaderId, kind: key.endsWith(".mp4") ? "VIDEO" : "IMAGE", status, storageKey: key, mimeType: key.endsWith(".mp4") ? "video/mp4" : "image/jpeg", bytes: words?.length ?? 0, sha256: "0".repeat(64) } });
}

describe("the day's copies", () => {
  it("hold the whole database and the finished uploads, and keep a file the site deletes", async () => {
    const keeper = (await db.user.create({ data: { email: "keeper@example.test", username: "night_keeper" }, select: { id: true } })).id;
    await upload("media/2026/10/finished.jpg", "READY", "a finished picture", keeper);
    await upload("media/2026/10/waiting.mp4", "PROCESSING", "a whole video, its faces not yet blurred", keeper);
    await upload("media/2026/10/gone.jpg", "READY", null, keeper);   // (its file deleted before the copy)
    const { made, files, deleted } = await backUp(new Date(), folder);
    expect(made).toMatch(new RegExp(`^${base}-\\d{4}-\\d{2}-\\d{2}-\\d{4}\\.db$`));
    expect(files).toBe(1);
    expect(deleted).toEqual([]);
    const day = `uploads-${made!.slice(base.length + 1, -".db".length)}`;
    expect(inFolder()).toEqual([made, day]);   // (nothing half-made left beside them)

    const copy = new Database(path.join(folder, made!), { readonly: true, fileMustExist: true });
    expect(copy.pragma("integrity_check", { simple: true })).toBe("ok");
    expect(copy.prepare("select username from User").all()).toEqual([{ username: "night_keeper" }]);
    copy.close();

    const copied = (key: string) => path.join(folder, day, key);
    expect(existsSync(copied("media/2026/10/waiting.mp4"))).toBe(false);
    expect(existsSync(copied("media/2026/10/gone.jpg"))).toBe(false);
    rmSync(path.join(uploads, "media/2026/10/finished.jpg"));   // (the site deletes it)
    expect(readFileSync(copied("media/2026/10/finished.jpg"), "utf8")).toBe("a finished picture");
  });

  it("are made once a day", async () => {
    expect((await backUp(new Date(Date.now() + 2 * HOUR), folder)).made).toBeNull();
    expect((await backUp(new Date(Date.now() + 25 * HOUR), folder)).made).not.toBeNull();
    expect(inFolder()).toHaveLength(4);
  });

  it(`go after ${BACKUP_KEPT_DAYS} days, with the copies made before a change, and nothing else in the folder does`, async () => {
    const aged = (name: string, days: number) => {
      writeFileSync(path.join(folder, name), "");
      const when = (Date.now() - days * 24 * HOUR) / 1000;
      utimesSync(path.join(folder, name), when, when);
      return name;
    };
    const old = (name: string) => {
      mkdirSync(path.join(folder, name, "media"), { recursive: true });
      return name;
    };
    const gone = [
      aged(`${base}-2026-01-01-0300.db`, BACKUP_KEPT_DAYS + 1),
      aged(`${base}-2026-01-02-before-a-change.db`, BACKUP_KEPT_DAYS + 0.5),
      aged(`${base}-2026-01-03-0300.db.partial`, 2),
      old("uploads-2026-01-01-0300"),
      old("uploads-2026-01-02-0300.partial"),
    ];
    const kept = [aged(`${base}-2026-01-08-0300.db`, BACKUP_KEPT_DAYS - 1), aged("other-2026-01-01-0300.db", 30), aged("notes.txt", 30), old("uploads-of-mine")];
    const { made, deleted } = await backUp(new Date(), folder);
    expect(made).toBeNull();   // (there is one from today)
    expect(deleted.sort()).toEqual(gone.sort());
    for (const name of kept) expect(existsSync(path.join(folder, name))).toBe(true);
  });

  it("are not made where no folder is named, or of a database that is not a file", async () => {
    expect(await backUp(new Date(), "")).toEqual({ made: null, files: 0, deleted: [] });
    expect(databaseFile("postgresql://db.example.test/prosophic")).toBeNull();
    expect(databaseFile("file:./live.db")).toBe("./live.db");
  });
});
