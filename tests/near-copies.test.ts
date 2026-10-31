// Near copies of footage (docs/features/verification.md): what looks like an earlier post by someone else, cut or
// re-encoded, goes to a moderator, and nothing shows until one confirms it. With real videos and pictures, through the
// real upload, ffmpeg and sharp, and a real (temporary) database. People are fictional.
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-near-storage-"));
const { db } = await import("@/lib/db");
const { saveUpload } = await import("@/lib/media/upload");
const { createPost } = await import("@/lib/posts/create");
const { feed } = await import("@/lib/posts/queries");
const { firstPostedIn } = await import("@/lib/media/originals");
const { decideNearCopy, fingerprintDue, hashOf, lookForCopies, nearCopiesCredited, nearCopiesToDecide, sameFootage } = await import("@/lib/media/near-copies");
const { resetLimits } = await import("@/lib/moderation/limits");

let work: string;
beforeAll(async () => {
  work = await mkdtemp(path.join(tmpdir(), "prosophic-near-"));
});
afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

let files = 0;
/** A video from one of ffmpeg's own pictures, with whatever is asked of it after. */
async function video(source: string, seconds: number, after: string[] = []): Promise<Buffer> {
  files += 1;
  const file = path.join(work, `video-${files}.mp4`);
  const made = spawnSync(ffmpegPath as string, ["-hide_banner", "-y", "-f", "lavfi", "-t", String(seconds), "-i", `${source}:r=10`, ...after, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", file]);
  expect(made.status, made.stderr?.toString().slice(-300)).toBe(0);
  return readFile(file);
}
const SCENE = "testsrc=s=320x240";
const OTHER_SCENE = "mandelbrot=s=320x240";

/** A picture with something in it: broad patches of light and dark, a different pattern for each seed. */
async function picture(seed: number, options: { width?: number; quality?: number } = {}): Promise<Buffer> {
  const width = options.width ?? 320;
  let state = seed * 7919 + 17;
  const patches = Buffer.from(Array.from({ length: 18 * 16 }, () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return (state >> 16) % 256;
  }));
  return sharp(patches, { raw: { width: 18, height: 16, channels: 1 } }).resize(width, Math.round((width * 3) / 4), { fit: "fill", kernel: "cubic" }).jpeg({ quality: options.quality ?? 90 }).toBuffer();
}

let made = 0;
async function person(name = "ana", data: Record<string, unknown> = {}) {
  made += 1;
  const username = `${name}_${made}`;
  return (await db.user.create({ data: { email: `${username}@example.test`, username, createdAt: new Date(Date.now() - 30 * 86_400_000), ...data } as never, select: { id: true } })).id;
}
/** Uploads a file, posts it, and looks at it for copies as the job would. */
async function post(author: string, file: Buffer, more: Record<string, unknown> = {}) {
  resetLimits();
  const upload = await saveUpload(author, file);
  const { id } = await createPost(author, { type: "FOOTAGE", body: `What it shows, ${made}, ${files}.`, mediaIds: [upload.id], links: [], claims: [], ...more });
  const found = await lookForCopies(id);
  return { postId: id, mediaId: upload.id, found };
}
const pending = (mediaId: string) => db.nearCopy.count({ where: { OR: [{ copyId: mediaId }, { originalId: mediaId }], decidedAt: null } });
const moderator = () => person("moderator", { role: "MODERATOR" });

describe("the fingerprint", () => {
  it("is nothing for a flat picture, which says nothing", () => {
    expect(hashOf(new Uint8Array(72).fill(0))).toBeNull();
    expect(hashOf(new Uint8Array(72).fill(200))).toBeNull();
    expect(hashOf(new Uint8Array(10))).toBeNull();
  });

  it("is 64 bits, and the same for the same picture", () => {
    const pixels = Uint8Array.from({ length: 72 }, (_, index) => (index * 37) % 251);
    const hash = hashOf(pixels)!;
    expect(hash).toBe(hashOf(pixels.slice()));
    expect(BigInt.asIntN(64, hash)).toBe(hash);
  });

  it("wants enough of the shorter file to match", () => {
    expect(sameFootage(1, 1, 1)).toBe(true);        // (a picture)
    expect(sameFootage(1, 1, 90)).toBe(true);       // (a picture out of a video)
    expect(sameFootage(2, 40, 40)).toBe(false);     // (two moments alike: a coincidence)
    expect(sameFootage(3, 40, 40)).toBe(false);     // (under a third)
    expect(sameFootage(12, 40, 40)).toBe(true);
    expect(sameFootage(4, 5, 120)).toBe(true);      // (a short cut of a long video)
    expect(sameFootage(0, 0, 40)).toBe(false);
  });
});

describe("finding what looks the same", () => {
  it("finds a video re-encoded smaller, and puts nothing on either post", async () => {
    const ana = await person();
    const first = await post(ana, await video(SCENE, 8));
    const copy = await post(await person("other"), await video(SCENE, 8, ["-vf", "scale=160:120", "-crf", "36"]));
    expect(copy.found).toBe(1);
    const [row] = await db.nearCopy.findMany({ where: { copyId: copy.mediaId } });
    expect(row).toMatchObject({ originalId: first.mediaId, decidedAt: null, same: null });
    expect(row.matched).toBeGreaterThanOrEqual(3);
    // (a likeness alone changes nothing a reader can see)
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: copy.mediaId } })).originalAssetId).toBeNull();
    expect(await firstPostedIn(copy.postId)).toBeNull();
  });

  it("finds a video with its start cut off", async () => {
    await post(await person(), await video(SCENE, 10));
    const copy = await post(await person("other"), await video(SCENE, 10, ["-ss", "3"]));
    expect(copy.found).toBeGreaterThanOrEqual(1);
  });

  it("finds a picture saved smaller and worse", async () => {
    const first = await post(await person(), await picture(11));
    const copy = await post(await person("other"), await picture(11, { width: 200, quality: 40 }));
    expect(copy.found).toBe(1);
    expect((await db.nearCopy.findFirstOrThrow({ where: { copyId: copy.mediaId } })).originalId).toBe(first.mediaId);
  });

  it("does not find different footage, or a different picture", async () => {
    const firstVideo = await post(await person(), await video(OTHER_SCENE, 8));
    const firstPicture = await post(await person(), await picture(23));
    expect(firstVideo.found).toBe(0);
    expect(firstPicture.found).toBe(0);
    expect(await pending(firstVideo.mediaId)).toBe(0);
    expect(await pending(firstPicture.mediaId)).toBe(0);
  });

  it("never compares someone's files with their own, so their anonymous posts stay apart from their public ones", async () => {
    const ana = await person();
    const shown = await post(ana, await picture(31));
    const anonymous = await post(ana, await picture(31, { width: 240, quality: 50 }), { anonymous: true });
    expect(anonymous.found).toBe(0);
    expect(await pending(shown.mediaId)).toBe(0);
  });

  it("leaves the very same file to the credit that needs nobody", async () => {
    const file = await picture(37);
    const first = await post(await person(), file);
    const again = await post(await person("other"), file);
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: again.mediaId } })).originalAssetId).toBe(first.mediaId);
    expect(again.found).toBe(0);
    expect(await pending(again.mediaId)).toBe(0);
  });

  it("does not match a post that was taken down", async () => {
    const first = await post(await person(), await picture(41));
    await db.post.update({ where: { id: first.postId }, data: { removedAt: new Date() } });
    const copy = await post(await person("other"), await picture(41, { width: 200 }));
    expect(copy.found).toBe(0);
  });

  it("finds it either way round: a file fingerprinted late may be the earlier one", async () => {
    const earlierAuthor = await person();
    const earlier = await post(earlierAuthor, await picture(43));
    await db.mediaFrame.deleteMany({ where: { mediaId: earlier.mediaId } });
    await db.mediaAsset.update({ where: { id: earlier.mediaId }, data: { framesAt: null } });
    const later = await post(await person("other"), await picture(43, { width: 200 }));
    expect(later.found).toBe(0);
    await db.mediaAsset.updateMany({ where: { id: { not: earlier.mediaId }, framesAt: null }, data: { framesAt: new Date() } });
    expect(await fingerprintDue()).toBe(1);
    expect(await db.nearCopy.findFirst({ where: { copyId: later.mediaId }, select: { originalId: true } })).toEqual({ originalId: earlier.mediaId });
  });

  it("does the same work once", async () => {
    const first = await post(await person(), await picture(47));
    expect(await lookForCopies(first.postId)).toBe(0);
    expect(await db.mediaFrame.count({ where: { mediaId: first.mediaId } })).toBe(1);
  });
});

describe("a moderator decides", () => {
  async function pair(seed: number, more: Record<string, unknown> = {}) {
    const originalAuthor = await person("first");
    const copyAuthor = await person("later");
    const first = await post(originalAuthor, await picture(seed), more);
    const copy = await post(copyAuthor, await picture(seed, { width: 200, quality: 50 }));
    const row = await db.nearCopy.findFirstOrThrow({ where: { copyId: copy.mediaId } });
    return { originalAuthor, copyAuthor, first, copy, row };
  }

  it("lists the two posts, and credits the first when they are the same", async () => {
    const { originalAuthor, copyAuthor, first, copy, row } = await pair(53);
    const decider = await moderator();
    expect((await nearCopiesToDecide(decider)).map((one) => one.id)).toContain(row.id);
    await decideNearCopy(decider, row.id, true);
    expect((await firstPostedIn(copy.postId))?.id).toBe(first.postId);
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: copy.mediaId } })).originalAssetId).toBe(first.mediaId);
    expect((await nearCopiesToDecide(decider)).map((one) => one.id)).not.toContain(row.id);
    expect(await db.notification.count({ where: { userId: originalAuthor, kind: "FOOTAGE_CREDITED", postId: copy.postId, actorId: null } })).toBe(1);
    expect(await db.notification.count({ where: { userId: copyAuthor, kind: "CREDITED_ORIGINAL", postId: copy.postId, actorId: null } })).toBe(1);
  });

  it("leaves both posts alone when they are not, and does not ask again", async () => {
    const { copy, row, originalAuthor } = await pair(59);
    const decider = await moderator();
    await decideNearCopy(decider, row.id, false);
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: copy.mediaId } })).originalAssetId).toBeNull();
    expect((await nearCopiesToDecide(decider)).map((one) => one.id)).not.toContain(row.id);
    expect(await db.notification.count({ where: { userId: originalAuthor, kind: "FOOTAGE_CREDITED" } })).toBe(0);
    // (looked at again, the same pair stays decided)
    await db.mediaFrame.deleteMany({ where: { mediaId: copy.mediaId } });
    await db.mediaAsset.update({ where: { id: copy.mediaId }, data: { framesAt: null } });
    expect(await lookForCopies(copy.postId)).toBe(0);
    expect((await nearCopiesToDecide(decider)).map((one) => one.id)).not.toContain(row.id);
  });

  it("can be undone, and tells nobody twice", async () => {
    const { copy, row, originalAuthor } = await pair(61);
    const decider = await moderator();
    await decideNearCopy(decider, row.id, true);
    expect((await nearCopiesCredited(decider)).map((one) => one.id)).toContain(row.id);
    await decideNearCopy(decider, row.id, false);
    expect(await firstPostedIn(copy.postId)).toBeNull();
    expect((await nearCopiesCredited(decider)).map((one) => one.id)).not.toContain(row.id);
    await decideNearCopy(decider, row.id, true);
    await decideNearCopy(decider, row.id, true);
    expect(await db.notification.count({ where: { userId: originalAuthor, kind: "FOOTAGE_CREDITED", postId: copy.postId } })).toBe(2);
  });

  it("is for moderators alone, and never about their own footage", async () => {
    const { row, copyAuthor, originalAuthor } = await pair(67);
    await expect(decideNearCopy(await person("reader"), row.id, true)).rejects.toThrow(/moderator/);
    await db.user.updateMany({ where: { id: { in: [copyAuthor, originalAuthor] } }, data: { role: "MODERATOR" } });
    await expect(decideNearCopy(copyAuthor, row.id, false)).rejects.toThrow(/your own footage/);
    await expect(decideNearCopy(originalAuthor, row.id, true)).rejects.toThrow(/your own footage/);
    expect((await db.nearCopy.findUniqueOrThrow({ where: { id: row.id } })).decidedAt).toBeNull();
  });

  it("credits the first of them, when the earlier post turns out to be a copy too", async () => {
    const decider = await moderator();
    const a = await post(await person("a"), await picture(71));
    const b = await post(await person("b"), await picture(71, { width: 240, quality: 60 }));
    const c = await post(await person("c"), await picture(71, { width: 200, quality: 50 }));
    const bOfA = await db.nearCopy.findFirstOrThrow({ where: { copyId: b.mediaId, originalId: a.mediaId } });
    await decideNearCopy(decider, bOfA.id, true);
    const cRow = await db.nearCopy.findFirstOrThrow({ where: { copyId: c.mediaId } });
    await decideNearCopy(decider, cRow.id, true);
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: c.mediaId } })).originalAssetId).toBe(a.mediaId);
  });

  it("keeps an anonymous reporter anonymous: to moderators, in the credit, and in what anyone is told", async () => {
    const { originalAuthor, copyAuthor, copy, row } = await pair(73, { anonymous: true });
    const owner = await db.user.findUniqueOrThrow({ where: { id: originalAuthor }, select: { username: true } });
    const decider = await moderator();
    const listed = await nearCopiesToDecide(decider);
    expect(JSON.stringify(listed)).not.toContain(owner.username!);
    expect(JSON.stringify(listed)).not.toContain(originalAuthor);
    await decideNearCopy(decider, row.id, true);
    // (what the later post's reader, and its author, see of who posted first)
    const seen = await feed({ tab: "breaking", viewerId: copyAuthor });
    const card = seen.posts.find((one) => one.id === copy.postId);
    expect(card).toBeTruthy();
    expect(JSON.stringify(card)).not.toContain(owner.username!);
    const told = await db.notification.findFirstOrThrow({ where: { userId: copyAuthor, kind: "CREDITED_ORIGINAL" }, select: { actorId: true, detail: true } });
    expect(told).toEqual({ actorId: null, detail: null });
  });
});

describe("what goes when a file goes", () => {
  it("takes its fingerprint and its pairs with it", async () => {
    const first = await post(await person(), await picture(79));
    const copy = await post(await person("other"), await picture(79, { width: 200 }));
    expect(await db.mediaFrame.count({ where: { mediaId: first.mediaId } })).toBe(1);
    await db.mediaAsset.delete({ where: { id: first.mediaId } });
    expect(await db.mediaFrame.count({ where: { mediaId: first.mediaId } })).toBe(0);
    expect(await pending(copy.mediaId)).toBe(0);
  });
});
