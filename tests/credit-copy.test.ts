// Saving a copy with its credit (docs/features/verification.md): who may, and what a copy carries. With real pictures and
// videos through the real upload, sharp, ffmpeg and the site's own text drawing, and a real (temporary) database.
// People are fictional.
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-copy-storage-"));
const { db } = await import("@/lib/db");
const { saveUpload } = await import("@/lib/media/upload");
const { createPost } = await import("@/lib/posts/create");
const { feed } = await import("@/lib/posts/queries");
const { CopyError, copyOfPost, COPY_MAX_SECONDS, creditedPicture, whatToCopy } = await import("@/lib/media/credit-copy");
const { describeVideo, readVideoInfo } = await import("@/lib/media/process");
const { siteBase } = await import("@/lib/site/share");
const { resetLimits } = await import("@/lib/moderation/limits");

let work: string;
beforeAll(async () => {
  work = await mkdtemp(path.join(tmpdir(), "prosophic-copy-"));
});
afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

let made = 0;
async function person(name = "ana", data: Record<string, unknown> = {}) {
  made += 1;
  const username = `${name}_${made}`;
  const { id } = await db.user.create({ data: { email: `${username}@example.test`, username, createdAt: new Date(Date.now() - 30 * 86_400_000), ...data } as never, select: { id: true } });
  return { id, username };
}
/** A white picture with a small mark in its corner, different each time so that it is nobody's copy. */
async function picture(width = 400, height = 300): Promise<Buffer> {
  made += 1;
  const mark = await sharp({ create: { width: 10, height: 10, channels: 3, background: { r: made % 256, g: (made * 7) % 256, b: (made * 13) % 256 } } }).png().toBuffer();
  return sharp({ create: { width, height, channels: 3, background: { r: 250, g: 250, b: 250 } } }).composite([{ input: mark, left: 0, top: 0 }]).jpeg({ quality: 95 }).toBuffer();
}
async function video(seconds: number, size = "320x240"): Promise<Buffer> {
  made += 1;
  const file = path.join(work, `video-${made}.mp4`);
  const done = spawnSync(ffmpegPath as string, ["-hide_banner", "-y", "-f", "lavfi", "-t", String(seconds), "-i", `testsrc=s=${size}:r=10`, "-f", "lavfi", "-t", String(seconds), "-i", "sine=frequency=440", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", "-c:a", "aac", "-shortest", file]);
  expect(done.status, done.stderr?.toString().slice(-300)).toBe(0);
  return readFile(file);
}
async function post(author: string, file: Buffer, more: Record<string, unknown> = {}) {
  resetLimits();
  const upload = await saveUpload(author, file);
  const { id } = await createPost(author, { type: "FOOTAGE", body: `What it shows, ${made}.`, mediaIds: [upload.id], links: [], claims: [], ...more });
  return { postId: id, mediaId: upload.id };
}
/** How a stretch of a picture measures, in brightness from 0 to 255. (Cut out first: sharp's stats read the file as it came.) */
async function stretch(file: Buffer, top: number, height: number) {
  const { width } = await sharp(file).metadata();
  const cut = await sharp(file).extract({ left: 0, top, width: width!, height }).greyscale().png().toBuffer();
  return (await sharp(cut).stats()).channels[0];
}
const brightness = async (file: Buffer, top: number, height: number) => (await stretch(file, top, height)).mean;

describe("who may save a copy", () => {
  it("is always the reporter, of their own post", async () => {
    const ana = await person();
    const { postId } = await post(ana.id, await picture());
    expect((await whatToCopy(postId, ana.id)).credit.by).toBe(`@${ana.username}`);
  });

  it("is nobody else, unless the reporter allows it", async () => {
    const ana = await person();
    const { postId } = await post(ana.id, await picture());
    const reader = await person("reader");
    await expect(whatToCopy(postId, reader.id)).rejects.toThrow(/has not allowed/);
    await db.user.update({ where: { id: ana.id }, data: { allowCopies: true } });
    expect((await whatToCopy(postId, reader.id)).credit.by).toBe(`@${ana.username}`);
    await db.user.update({ where: { id: ana.id }, data: { allowCopies: false } });
    await expect(whatToCopy(postId, reader.id)).rejects.toThrow(/has not allowed/);
  });

  it("is never someone else for an anonymous post, even if they allow copies, and it stays anonymous for its reporter", async () => {
    const ana = await person("ana", { allowCopies: true });
    const { postId } = await post(ana.id, await picture(), { anonymous: true });
    await expect(whatToCopy(postId, (await person("reader")).id)).rejects.toThrow(/anonymous post/);
    const { credit } = await whatToCopy(postId, ana.id);
    expect(credit.by).toBe("Anonymous source");
    expect(JSON.stringify(credit)).not.toContain(ana.username);
  });

  it("is nobody, for a post labelled False, not even its reporter", async () => {
    const ana = await person("ana", { allowCopies: true });
    const { postId } = await post(ana.id, await picture());
    await db.post.update({ where: { id: postId }, data: { status: "FALSE" } });
    await expect(whatToCopy(postId, ana.id)).rejects.toThrow(/labelled False/);
    await expect(whatToCopy(postId, (await person("reader")).id)).rejects.toThrow(/labelled False/);
  });

  it("is not someone blocked, either way", async () => {
    const ana = await person("ana", { allowCopies: true });
    const { postId } = await post(ana.id, await picture());
    const blocked = await person("blocked");
    const blocker = await person("blocker");
    await db.block.createMany({ data: [{ blockerId: ana.id, blockedId: blocked.id }, { blockerId: blocker.id, blockedId: ana.id }] });
    await expect(whatToCopy(postId, blocked.id)).rejects.toBeInstanceOf(CopyError);
    await expect(whatToCopy(postId, blocker.id)).rejects.toBeInstanceOf(CopyError);
  });

  it("finds nothing for a post taken down, a reply, or a post with no footage", async () => {
    const ana = await person("ana", { allowCopies: true });
    const reader = await person("reader");
    const { postId } = await post(ana.id, await picture());
    resetLimits();
    const words = await createPost(ana.id, { type: "REPORT", headline: "The ferry stopped at Fenwick", body: "It stopped at four.", place: "Fenwick" });
    await expect(whatToCopy(words.id, reader.id)).rejects.toThrow(/no picture or video/);
    const reply = await createPost(reader.id, { type: "DEBATE", body: "I saw this too.", parentId: postId, mediaIds: [(await saveUpload(reader.id, await picture())).id] });
    await expect(whatToCopy(reply.id, reader.id)).rejects.toBeInstanceOf(CopyError);
    await db.post.update({ where: { id: postId }, data: { removedAt: new Date() } });
    await expect(whatToCopy(postId, reader.id)).rejects.toThrow(/no longer up/);
  });

  it("leaves a video over the limit alone", async () => {
    const ana = await person();
    const { postId, mediaId } = await post(ana.id, await video(1));
    await db.mediaAsset.update({ where: { id: mediaId }, data: { durationSeconds: COPY_MAX_SECONDS + 1 } });
    await expect(whatToCopy(postId, ana.id)).rejects.toThrow(/too long/);
  });
});

describe("what a copy says", () => {
  it("is who reported it, its label, and the way back", async () => {
    const ana = await person();
    const { postId } = await post(ana.id, await picture());
    expect((await whatToCopy(postId, ana.id)).credit).toEqual({ by: `@${ana.username}`, label: "Unverified", link: `${siteBase().host}/post/${postId}` });
    await db.post.update({ where: { id: postId }, data: { status: "VERIFIED" } });
    expect((await whatToCopy(postId, ana.id)).credit.label).toBe("Verified");
  });

  it("credits who posted it first, links to their post, and leaves it to them", async () => {
    const first = await person("first");
    const later = await person("later", { allowCopies: true });
    const reader = await person("reader");
    const original = await post(first.id, await picture());
    const copy = await post(later.id, await picture());
    await db.mediaAsset.update({ where: { id: copy.mediaId }, data: { originalAssetId: original.mediaId } });
    // (the person who posted it again cannot allow it, nor save it as their own)
    await expect(whatToCopy(copy.postId, later.id)).rejects.toThrow(/has not allowed/);
    await expect(whatToCopy(copy.postId, reader.id)).rejects.toThrow(/has not allowed/);
    await db.user.update({ where: { id: first.id }, data: { allowCopies: true } });
    const { credit } = await whatToCopy(copy.postId, reader.id);
    expect(credit.by).toBe(`@${first.username}`);
    expect(credit.link).toBe(`${siteBase().host}/post/${original.postId}`);
  });

  it("falls back on the post itself if the first post is gone", async () => {
    const first = await person("first", { allowCopies: true });
    const later = await person("later");
    const original = await post(first.id, await picture());
    const copy = await post(later.id, await picture());
    await db.mediaAsset.update({ where: { id: copy.mediaId }, data: { originalAssetId: original.mediaId } });
    await db.post.update({ where: { id: original.postId }, data: { removedAt: new Date() } });
    expect((await whatToCopy(copy.postId, later.id)).credit.by).toBe(`@${later.username}`);
  });

  it("will not credit an anonymous first post by name, and only its reporter may save it", async () => {
    const first = await person("first", { allowCopies: true });
    const later = await person("later");
    const original = await post(first.id, await picture(), { anonymous: true });
    const copy = await post(later.id, await picture());
    await db.mediaAsset.update({ where: { id: copy.mediaId }, data: { originalAssetId: original.mediaId } });
    await expect(whatToCopy(copy.postId, later.id)).rejects.toThrow(/anonymous post/);
    expect((await whatToCopy(copy.postId, first.id)).credit.by).toBe("Anonymous source");
  });

  it("does not offer an anonymous post in a feed, however its author chose", async () => {
    const ana = await person("ana", { allowCopies: true });
    const reader = await person("reader");
    const shown = await post(ana.id, await picture());
    const hidden = await post(ana.id, await picture(), { anonymous: true });
    const { posts } = await feed({ tab: "breaking", viewerId: reader.id });
    expect(posts.find((one) => one.id === shown.postId)?.author).toMatchObject({ allowCopies: true });
    expect(posts.find((one) => one.id === hidden.postId)?.author).toMatchObject({ allowCopies: false });
  });
});

describe("the copy itself", () => {
  const credit = { by: "@amina_reports", label: "Unverified", link: "prosophic.example/post/abc123" };

  it("burns a dark strip into the foot of a picture, leaving the rest", async () => {
    const before = await picture(400, 300);
    const after = await creditedPicture(before, credit);
    const { width, height, format } = await sharp(after).metadata();
    expect({ width, height, format }).toEqual({ width: 400, height: 300, format: "jpeg" });
    expect(await brightness(after, 0, 150)).toBeGreaterThan(240);                 // (the picture, untouched)
    expect(await brightness(after, height! - 20, 20)).toBeLessThan(150);           // (the strip)
  });

  it("really writes on the strip", async () => {
    const plain = await creditedPicture(await picture(800, 600), { by: "x", label: "y", link: "z" });
    const written = await creditedPicture(await picture(800, 600), { by: "@a_rather_long_username", label: "Unverified", link: "prosophic.example/post/abcdefghijklmnop" });
    expect((await stretch(written, 530, 70)).max).toBeGreaterThan(200);            // (white letters on it)
    expect((await stretch(written, 530, 70)).stdev).toBeGreaterThan((await stretch(plain, 530, 70)).stdev);   // (and more of them)
  });

  it("carries no metadata, and copes with a very small picture", async () => {
    const tagged = await sharp(await picture(200, 40)).withExif({ IFD0: { Copyright: "Someone" } }).jpeg().toBuffer();
    expect((await sharp(tagged).metadata()).exif).toBeTruthy();
    const after = await creditedPicture(tagged, credit);
    expect((await sharp(after).metadata()).exif).toBeUndefined();
  });

  it("makes a video, keeping its sound, its length and no metadata, with the strip along its foot", async () => {
    const ana = await person();
    const { postId } = await post(ana.id, await video(2));
    const copy = await copyOfPost(postId, ana.id);
    expect(copy.mimeType).toBe("video/mp4");
    expect(copy.name).toBe(`prosophic-${postId}.mp4`);
    const file = path.join(work, "saved.mp4");
    await writeFile(file, copy.data);
    const described = await describeVideo(file);
    const info = readVideoInfo(described);
    expect(info).toMatchObject({ width: 320, height: 240 });
    expect(Math.round(info.durationSeconds!)).toBe(2);
    expect(described).toMatch(/Audio: aac/);
    expect(described).not.toMatch(/comment|encoder\s*:\s*Lavf.*title/i);
    // (the last picture's foot is dark, and its middle is not)
    const frame = path.join(work, "frame.png");
    const grabbed = spawnSync(ffmpegPath as string, ["-hide_banner", "-y", "-i", file, "-frames:v", "1", frame]);
    expect(grabbed.status).toBe(0);
    const still = await readFile(frame);
    expect(await brightness(still, 228, 12)).toBeLessThan(await brightness(still, 60, 60));
  });

  it("makes a picture copy, named for the post it credits", async () => {
    const ana = await person();
    const { postId } = await post(ana.id, await picture());
    const copy = await copyOfPost(postId, ana.id);
    expect(copy).toMatchObject({ mimeType: "image/jpeg", name: `prosophic-${postId}.jpg` });
    expect((await sharp(copy.data).metadata()).format).toBe("jpeg");
  });

  it("makes a tall video within its size, with both sides even", async () => {
    const ana = await person();
    const { postId } = await post(ana.id, await video(1, "1080x1920"));
    const copy = await copyOfPost(postId, ana.id);
    const file = path.join(work, "tall.mp4");
    await writeFile(file, copy.data);
    const { width, height } = readVideoInfo(await describeVideo(file));
    expect(width).toBe(720);
    expect(height).toBe(1280);
  });
});
