// A file sent from a device's outbox is stored once. The rules that must hold: sent again under the same key by the
// same person, it is the upload already here (nothing new is stored, and it does not count against the hour's
// allowance); a key is one person's own; a file with no key is always a new upload; and an upload that failed is not
// handed back as if it were good. Against a real (temporary) database.
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-upload-keys-"));
delete process.env.C2PA_SIGN_CERT;
delete process.env.C2PA_SIGN_KEY;
const { db } = await import("@/lib/db");
const { saveUpload, uploadByKey } = await import("@/lib/media/upload");
const { clientIdOk, newClientId } = await import("@/lib/outbox/logic");

let ana: string, ben: string;
beforeAll(async () => {
  const make = (name: string) => db.user.create({ data: { email: `${name}@example.test`, username: name }, select: { id: true } });
  [ana, ben] = (await Promise.all([make("ana_uploads"), make("ben_uploads")])).map((user) => user.id);
});

const photo = (shade: number) => sharp({ create: { width: 48, height: 32, channels: 3, background: { r: shade, g: 90, b: 60 } } }).jpeg().toBuffer();
/** Every file the site is keeping, wherever under its storage folder. */
const stored = (): number => readdirSync(process.env.STORAGE_LOCAL_DIR!, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).length;

describe("a file sent under a key from the device", () => {
  it("is stored once, however many times it is sent, and is found again by its key", async () => {
    const key = newClientId();
    expect(clientIdOk(key)).toBe(true);
    expect(await uploadByKey(ana, key)).toBeNull();   // (not arrived yet: the device sends it)
    const first = await saveUpload(ana, await photo(40), { clientKey: key });
    const files = stored();
    const again = await saveUpload(ana, await photo(40), { clientKey: key });
    expect(again).toEqual(first);
    expect(await uploadByKey(ana, key)).toEqual(first);   // (what the device asks before it sends a second time)
    expect(await db.mediaAsset.count({ where: { uploaderId: ana } })).toBe(1);
    expect(stored()).toBe(files);
  });

  it("is that person's own: the same key from someone else is their own upload", async () => {
    const key = newClientId();
    const mine = await saveUpload(ana, await photo(80), { clientKey: key });
    expect(await uploadByKey(ben, key)).toBeNull();
    const theirs = await saveUpload(ben, await photo(80), { clientKey: key });
    expect(theirs.id).not.toBe(mine.id);
    expect((await uploadByKey(ben, key))?.id).toBe(theirs.id);
  });

  it("is a new upload each time when it has no key, or another key", async () => {
    const before = await db.mediaAsset.count({ where: { uploaderId: ben } });
    const one = await saveUpload(ben, await photo(120));
    const two = await saveUpload(ben, await photo(120));
    const three = await saveUpload(ben, await photo(120), { clientKey: newClientId() });
    expect(new Set([one.id, two.id, three.id]).size).toBe(3);
    expect(await db.mediaAsset.count({ where: { uploaderId: ben } })).toBe(before + 3);
  });

  it("is sent afresh when what arrived before could not be used", async () => {
    const key = newClientId();
    const failed = await saveUpload(ana, await photo(160), { clientKey: key });
    await db.mediaAsset.update({ where: { id: failed.id }, data: { status: "FAILED" } });
    expect(await uploadByKey(ana, key)).toBeNull();
    const fresh = await saveUpload(ana, await photo(160), { clientKey: key });
    expect(fresh.id).not.toBe(failed.id);
    expect((await uploadByKey(ana, key))?.id).toBe(fresh.id);
  });
});
