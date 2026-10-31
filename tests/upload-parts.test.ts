// Uploads that resume (docs/features/clips-and-camera.md). The browser's own code (components/composer/upload.ts) talks to
// the real routes here, with `fetch` joined straight to them, so that a connection lost part-way can be staged: what was
// sent stays sent, and only what is missing goes again. Against a real (temporary) database and real files.
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

const signedIn = vi.hoisted(() => ({ id: "" }));
vi.mock("@/lib/accounts/session", async (original) => ({
  ...(await original<object>()),
  getViewer: async () => (signedIn.id ? { id: signedIn.id, username: "someone", displayName: null, role: "USER" } : null),
}));

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-parts-storage-"));
const { db } = await import("@/lib/db");
const { getStorage } = await import("@/lib/storage");
const { discardOldParts, discardPartsOf, keepPart, OPEN_AT_ONCE, partsHere, PartsMissingError, wholeFile } = await import("@/lib/media/parts");
const { partBytes, partsIn, PART_BYTES, PARTS_FROM_BYTES, PARTS_KEPT_HOURS } = await import("@/lib/media/part-rules");
const { UploadError, uploadFile } = await import("@/components/composer/upload");
const media = await import("@/app/api/media/route");
const parts = await import("@/app/api/media/parts/route");
const { panic } = await import("@/lib/safety/panic");
const { deleteAccount } = await import("@/lib/accounts/deletion");

let made = 0;
async function person() {
  made += 1;
  const username = `parts_${made}`;
  return (await db.user.create({ data: { email: `${username}@example.test`, username }, select: { id: true } })).id;
}
const key = () => `upload-key-${(made += 1)}-abcdefghijkl`;
const sha = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const filled = (bytes: number, value = 7) => Buffer.alloc(bytes, value);
const stored = (uploaderId: string, clientKey: string, n: number) => getStorage().get(`parts/${uploaderId}/${clientKey}/${n}`);

/** A real picture over the size that goes in parts: noise does not shrink. */
async function largePicture() {
  return sharp({ create: { width: 2000, height: 2000, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 60 } } }).png({ compressionLevel: 0 }).toBuffer();
}

/** `fetch` joined to the routes. `drop`: says which requests are lost on the way, as a poor signal loses them. */
function network(drop: (url: string, method: string) => boolean = () => false) {
  const seen: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    if (drop(url, method)) throw new TypeError("Failed to fetch");
    seen.push(`${method} ${url}`);
    const request = new Request(new URL(url, "http://localhost:3000"), init);
    const address = new URL(request.url).pathname;
    if (address === "/api/media/parts") return method === "PUT" ? parts.PUT(request) : parts.GET(request);
    if (address === "/api/media") return method === "POST" ? media.POST(request) : media.GET(request);
    throw new Error(`nothing here answers ${address}`);
  });
  return seen;
}
const partsSent = (seen: string[]) => seen.filter((one) => one.startsWith("PUT")).map((one) => Number(new URL(one.split(" ")[1], "http://x").searchParams.get("n")));

beforeEach(() => {
  signedIn.id = "";
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("how a file is cut up", () => {
  it("adds up to the file, however it divides", () => {
    for (const bytes of [1, PART_BYTES - 1, PART_BYTES, PART_BYTES + 1, PART_BYTES * 3, PART_BYTES * 3 + 5, 500 * 1024 * 1024]) {
      const lengths = Array.from({ length: partsIn(bytes) }, (_, n) => partBytes(bytes, n));
      expect(lengths.reduce((sum, length) => sum + length, 0)).toBe(bytes);
      expect(lengths.every((length) => length > 0 && length <= PART_BYTES)).toBe(true);
    }
  });
});

describe("the parts of a file", () => {
  it("are made whole in order, whatever order they came in", async () => {
    const me = await person(), clientKey = key();
    const bytes = PART_BYTES * 2 + 100;
    expect(await partsHere(me, clientKey, bytes)).toEqual([]);
    const pieces = [filled(PART_BYTES, 1), filled(PART_BYTES, 2), filled(100, 3)];
    for (const n of [2, 0, 1]) await keepPart(me, clientKey, n, pieces[n], sha(pieces[n]));
    expect(await partsHere(me, clientKey, bytes)).toEqual([0, 1, 2]);
    expect((await wholeFile(me, clientKey)).equals(Buffer.concat(pieces))).toBe(true);
  });

  it("are kept once, sent twice", async () => {
    const me = await person(), clientKey = key();
    await partsHere(me, clientKey, 100);
    await keepPart(me, clientKey, 0, filled(100), sha(filled(100)));
    await keepPart(me, clientKey, 0, filled(100), sha(filled(100)));
    expect(await partsHere(me, clientKey, 100)).toEqual([0]);
  });

  it("refuse what did not arrive whole, or does not belong", async () => {
    const me = await person(), clientKey = key();
    await partsHere(me, clientKey, PART_BYTES + 10);
    await expect(keepPart(me, clientKey, 1, filled(9), sha(filled(9)))).rejects.toBeInstanceOf(PartsMissingError);                 // (cut short)
    await expect(keepPart(me, clientKey, 1, filled(10), sha(filled(10, 9)))).rejects.toBeInstanceOf(PartsMissingError);             // (changed on the way)
    await expect(keepPart(me, clientKey, 2, filled(10), sha(filled(10)))).rejects.toThrow(/does not belong/);
    await expect(keepPart(me, clientKey, -1, filled(10), sha(filled(10)))).rejects.toThrow(/does not belong/);
    await expect(keepPart(me, key(), 0, filled(10), sha(filled(10)))).rejects.toBeInstanceOf(PartsMissingError);                    // (never begun)
    expect(await partsHere(me, clientKey, PART_BYTES + 10)).toEqual([]);
  });

  it("are not made whole with one missing", async () => {
    const me = await person(), clientKey = key();
    await partsHere(me, clientKey, PART_BYTES + 10);
    await keepPart(me, clientKey, 0, filled(PART_BYTES), sha(filled(PART_BYTES)));
    await expect(wholeFile(me, clientKey)).rejects.toBeInstanceOf(PartsMissingError);
  });

  it("are one person's alone, under the same key", async () => {
    const me = await person(), other = await person(), clientKey = key();
    await partsHere(me, clientKey, 100);
    await keepPart(me, clientKey, 0, filled(100, 1), sha(filled(100, 1)));
    expect(await partsHere(other, clientKey, 100)).toEqual([]);
    await expect(wholeFile(other, clientKey)).rejects.toBeInstanceOf(PartsMissingError);
  });

  it("start afresh for another file under the same key, and leave nothing of the first", async () => {
    const me = await person(), clientKey = key();
    await partsHere(me, clientKey, 100);
    await keepPart(me, clientKey, 0, filled(100), sha(filled(100)));
    expect(await partsHere(me, clientKey, 200)).toEqual([]);
    expect(await stored(me, clientKey, 0)).toBeNull();
  });

  it("are limited, as they take up the disk, and over-large files are refused", async () => {
    const me = await person();
    for (let open = 0; open < OPEN_AT_ONCE; open += 1) await partsHere(me, key(), 100);
    await expect(partsHere(me, key(), 100)).rejects.toThrow(/still on their way/);
    await expect(partsHere(await person(), key(), 2 * 1024 * 1024 * 1024)).rejects.toThrow(/too large/);
    await expect(partsHere(await person(), key(), 0)).rejects.toThrow(/could not be read/);
    await expect(partsHere(await person(), key(), Number.NaN)).rejects.toThrow(/could not be read/);
  });
});

describe("what never finishes", () => {
  it("is gone after its hours, parts and all, as the Privacy Policy says", async () => {
    const me = await person(), clientKey = key(), kept = key();
    const long = new Date(Date.now() - (PARTS_KEPT_HOURS + 1) * 3_600_000);
    await partsHere(me, clientKey, 100, long);
    await keepPart(me, clientKey, 0, filled(100), sha(filled(100)));
    await partsHere(me, kept, 100);
    await keepPart(me, kept, 0, filled(100), sha(filled(100)));
    await discardOldParts();
    expect(await stored(me, clientKey, 0)).toBeNull();
    expect(await db.partialUpload.count({ where: { uploaderId: me, clientKey } })).toBe(0);
    expect(await stored(me, kept, 0)).not.toBeNull();
  });

  it("is not picked up again once its time is over, though the tidying up has not reached it", async () => {
    const me = await person(), clientKey = key();
    const long = new Date(Date.now() - (PARTS_KEPT_HOURS + 1) * 3_600_000);
    await partsHere(me, clientKey, 100, long);
    await keepPart(me, clientKey, 0, filled(100), sha(filled(100)));
    expect(await partsHere(me, clientKey, 100)).toEqual([]);
    expect(await stored(me, clientKey, 0)).toBeNull();
  });

  it("goes at once with the panic button, whatever else it was set to do", async () => {
    const me = await person(), clientKey = key();
    await db.user.update({ where: { id: me }, data: { panicHide: false, panicTell: false, panicSignOut: false } });
    await partsHere(me, clientKey, 100);
    await keepPart(me, clientKey, 0, filled(100), sha(filled(100)));
    await panic(me);
    expect(await stored(me, clientKey, 0)).toBeNull();
  });

  it("goes with the account, from storage too", async () => {
    const me = await person(), clientKey = key();
    await partsHere(me, clientKey, 100);
    await keepPart(me, clientKey, 0, filled(100), sha(filled(100)));
    expect(await deleteAccount(me)).toBe(true);
    expect(await stored(me, clientKey, 0)).toBeNull();
  });

  it("goes for one person only", async () => {
    const me = await person(), other = await person(), clientKey = key();
    await partsHere(other, clientKey, 100);
    await keepPart(other, clientKey, 0, filled(100), sha(filled(100)));
    await discardPartsOf(me);
    expect(await stored(other, clientKey, 0)).not.toBeNull();
  });
});

describe("sending a large file from the browser", () => {
  it("goes up in parts, and arrives as the very same file, with its parts gone", async () => {
    signedIn.id = await person();
    const picture = await largePicture();
    expect(picture.length).toBeGreaterThan(PARTS_FROM_BYTES);
    const seen = network();
    const clientKey = key();
    const saved = await uploadFile(new Blob([new Uint8Array(picture)]), { name: "large.png", key: clientKey });
    expect(partsSent(seen)).toEqual(Array.from({ length: partsIn(picture.length) }, (_, n) => n));
    const row = await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id }, select: { sourceSha256: true, status: true, clientKey: true } });
    expect(row).toEqual({ sourceSha256: sha(picture), status: "READY", clientKey });
    expect(await db.partialUpload.count({ where: { uploaderId: signedIn.id } })).toBe(0);
    expect(await stored(signedIn.id, clientKey, 0)).toBeNull();
  });

  it("picks up where it stopped: what arrived is not sent again", async () => {
    signedIn.id = await person();
    const picture = await largePicture();
    const clientKey = key();
    const count = partsIn(picture.length);
    // (the signal goes as the second part goes up, and stays gone through the tries)
    const lost = network((url, method) => method === "PUT" && new URL(url, "http://x").searchParams.get("n") === "1");
    await expect(uploadFile(new Blob([new Uint8Array(picture)]), { name: "large.png", key: clientKey })).rejects.toMatchObject({ kind: "network" });
    expect(partsSent(lost)).toEqual([0]);
    // (it comes back)
    const back = network();
    const saved = await uploadFile(new Blob([new Uint8Array(picture)]), { name: "large.png", key: clientKey });
    expect(partsSent(back)).toEqual(Array.from({ length: count - 1 }, (_, n) => n + 1));
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } })).sourceSha256).toBe(sha(picture));
  }, 60_000);

  it("rides out a short drop without troubling anyone", async () => {
    signedIn.id = await person();
    const picture = await largePicture();
    let drops = 2;
    network((url, method) => method === "PUT" && new URL(url, "http://x").searchParams.get("n") === "1" && drops-- > 0);
    const saved = await uploadFile(new Blob([new Uint8Array(picture)]), { name: "large.png", key: key() });
    expect(saved.status).toBe("READY");
  }, 60_000);

  it("finishes only once, if the answer to the last step was lost", async () => {
    signedIn.id = await person();
    const picture = await largePicture();
    const clientKey = key();
    network();
    const first = await uploadFile(new Blob([new Uint8Array(picture)]), { name: "large.png", key: clientKey });
    // (sent again, as an outbox does when the answer never came: its parts are gone, and the file is here)
    const form = new FormData();
    form.set("parts", clientKey);
    form.set("clientKey", clientKey);
    const again = await media.POST(new Request("http://localhost:3000/api/media", { method: "POST", body: form }));
    expect(((await again.json()) as { id: string }).id).toBe(first.id);
    expect(await db.mediaAsset.count({ where: { clientKey } })).toBe(1);
  });

  it("says so, and is tried again later, if the last step finds parts missing", async () => {
    signedIn.id = await person();
    const clientKey = key();
    await partsHere(signedIn.id, clientKey, PART_BYTES + 10);
    const form = new FormData();
    form.set("parts", clientKey);
    form.set("clientKey", clientKey);
    const answer = await media.POST(new Request("http://localhost:3000/api/media", { method: "POST", body: form }));
    expect(answer.status).toBe(409);
  });

  it("is refused for someone signed out, and that stops the sending", async () => {
    signedIn.id = "";
    network();
    await expect(uploadFile(new Blob([new Uint8Array(PARTS_FROM_BYTES)]), { name: "large.bin", key: key() })).rejects.toMatchObject({ kind: "signed-out" });
  });

  it("leaves a small file as it was: one request", async () => {
    signedIn.id = await person();
    const small = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#884422" } }).jpeg().toBuffer();
    const seen = network();
    await uploadFile(new Blob([new Uint8Array(small)]), { name: "small.jpg", key: key() });
    expect(seen).toEqual(["POST /api/media"]);
  });

  it("sends a file with takes to join whole, as those go together", async () => {
    signedIn.id = await person();
    const seen = network();
    await uploadFile(new Blob([new Uint8Array(PARTS_FROM_BYTES)]), { name: "large.bin", key: key(), takes: [new Blob(["x"])] }).catch((error: unknown) => {
      expect(error).toBeInstanceOf(UploadError);   // (it is no real video: what matters is how it was sent)
    });
    expect(partsSent(seen)).toEqual([]);
  });
});
