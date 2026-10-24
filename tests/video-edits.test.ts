// Trimming a video and taking off its sound. What must hold: what is asked arrives whole or nothing is stored; a trim
// starts on the very picture asked for (not on the stored keyframe before it) and keeps only that part; sound taken off
// is gone; the whole video is never shown, and is deleted once the new copy exists; the post says what was done and how
// long the recording was. Real ffmpeg on videos made here (each second a different brightness, so where a trim starts
// can be seen), a real (temporary) database and storage folder.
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
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-trim-storage-"));
const { db } = await import("@/lib/db");
const { BLUR_JOB, editVideo } = await import("@/lib/media/blur-video");
const { describeVideo, MediaError } = await import("@/lib/media/process");
const { editQueuedVideo, saveUpload } = await import("@/lib/media/upload");
const { publishedManifest } = await import("@/lib/media/provenance");
const { getStorage } = await import("@/lib/storage");
const { clock, readTrim, readVideoEdits, videoEditKinds, videoEditsSentence } = await import("@/lib/media/video-edits");

const ffmpeg = ffmpegPath as string;
let work: string;
let reporter: string;
beforeAll(async () => {
  work = await mkdtemp(path.join(tmpdir(), "prosophic-trim-test-"));
  reporter = (await db.user.create({ data: { email: "trimmer@example.test", username: "trimming_reporter" }, select: { id: true } })).id;
});
afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

/** A video whose brightness steps up each second (0, 60, 120, 180, ...), with a tone, and one keyframe only, at its start
 *  (so that a cut made by copying would start at the wrong picture). */
async function steppedVideo(name: string, seconds = 4, options: { rate?: number; size?: number } = {}): Promise<Buffer> {
  const { rate = 10, size = 64 } = options;
  const file = path.join(work, name);
  const made = spawnSync(ffmpeg, [
    "-hide_banner", "-y",
    "-f", "lavfi", "-i", `nullsrc=s=${size}x${size}:d=${seconds}:r=${rate},geq=lum='min(255,floor(T)*60)':cb=128:cr=128`,
    "-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`,
    "-c:v", "libx264", "-g", "100000", "-c:a", "aac", "-shortest",
    "-metadata", "title=Outside the town hall",
    file,
  ]);
  expect(made.status, made.stderr?.toString().slice(-400)).toBe(0);
  return readFile(file);
}

async function described(video: Buffer, name: string): Promise<string> {
  const file = path.join(work, name);
  await writeFile(file, video);
  return describeVideo(file);
}

/** How bright the first picture of a video is, on average (0 to 255). */
async function firstBrightness(video: Buffer): Promise<number> {
  const file = path.join(work, `first-${Math.random().toString(36).slice(2)}.mp4`);
  await writeFile(file, video);
  const png = spawnSync(ffmpeg, ["-hide_banner", "-i", file, "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"], { maxBuffer: 16 * 1024 * 1024 });
  expect(png.status, png.stderr?.toString().slice(-400)).toBe(0);
  const { channels } = await sharp(png.stdout).greyscale().stats();
  return channels[0].mean;
}

describe("what is asked of a video", () => {
  it("is read whole, or refused whole, so a video is never published whole or with its sound by mistake", () => {
    expect(readVideoEdits(JSON.stringify({ trim: { start: 1.234, end: 5.678 }, mute: true }))).toEqual({ trim: { start: 1.23, end: 5.68 }, mute: true });
    expect(readVideoEdits({ trim: null, mute: true })).toEqual({ trim: null, mute: true });
    expect(readVideoEdits({ trim: { start: -3, end: 2 } })).toEqual({ trim: { start: 0, end: 2 }, mute: false });
    for (const nothing of [undefined, null, "", "  ", JSON.stringify({ mute: false }), JSON.stringify({})]) expect(readVideoEdits(nothing), String(nothing)).toBeUndefined();
    for (const bad of ["not json", "[1,2]", JSON.stringify({ mute: "yes" }), JSON.stringify({ trim: { start: 2, end: 2.5 } }), JSON.stringify({ trim: { start: "1", end: 4 } }), JSON.stringify({ trim: { start: 4, end: 1 } }), JSON.stringify({ trim: "0-4" }), JSON.stringify(5)]) {
      expect(readVideoEdits(bad), bad).toBeNull();
    }
    expect(readTrim({ start: 0, end: Number.POSITIVE_INFINITY })).toBeNull();
    expect(videoEditKinds({ trim: { start: 1, end: 3 }, mute: true })).toEqual(["trim", "mute"]);
    expect(videoEditKinds({ trim: null, mute: true })).toEqual(["mute"]);
  });

  it("is said on the post plainly, with how long the recording was", () => {
    expect([clock(7.4), clock(112), clock(3723)]).toEqual(["0:07", "1:52", "1:02:03"]);
    expect(videoEditsSentence(["trim"], { trimmedFrom: 112, durationSeconds: 40.2 })).toBe("Trimmed by the reporter to 0:40 of a 1:52 recording.");
    expect(videoEditsSentence(["trim", "mute"], { trimmedFrom: 112, durationSeconds: 40 })).toBe("Trimmed by the reporter to 0:40 of a 1:52 recording, and its sound taken off.");
    expect(videoEditsSentence(["mute"], { trimmedFrom: null, durationSeconds: 30 })).toBe("Its sound was taken off by the reporter.");
    expect(videoEditsSentence(["trim"], { trimmedFrom: null, durationSeconds: null })).toBe("Trimmed by the reporter.");
  });

  it("is in the Content Credentials the site signs", () => {
    const actions = (publishedManifest({ rewritten: "re-encoded", facesBlurred: false, edits: ["trim", "mute"], original: null }).assertions as { data: { actions?: { action: string; description?: string }[] } }[])[0].data.actions!;
    expect(actions.map((action) => action.description)).toEqual(expect.arrayContaining([expect.stringMatching(/^Trimmed by the person who made this/), expect.stringMatching(/sound was taken off/)]));
  });
});

describe("a video made again", () => {
  it("trimmed: starts on the very second asked for, keeps only that part, without its metadata", async () => {
    const original = await steppedVideo("stepped.mp4");
    expect(await firstBrightness(original)).toBeLessThan(10);
    const trimmed = await editVideo(original, { trim: { start: 2, end: 3.5 } });
    expect([trimmed.kind, trimmed.mimeType, trimmed.metadataStripped]).toEqual(["VIDEO", "video/mp4", true]);
    expect(trimmed.durationSeconds).toBeGreaterThan(1.3);
    expect(trimmed.durationSeconds).toBeLessThan(1.7);
    expect(Math.abs((await firstBrightness(trimmed.data)) - 120)).toBeLessThan(15);   // the third second's grey, not the first's black
    const info = await described(trimmed.data, "trimmed.mp4");
    expect(info).toMatch(/Video: h264/);
    expect(info).toMatch(/Audio: aac/);
    expect(info).not.toMatch(/Outside the town hall/);
  }, 60_000);

  it("without its sound: no sound at all, and the picture copied as it was when nothing else is asked", async () => {
    const original = await steppedVideo("loud.mp4");
    const silent = await editVideo(original, { mute: true });
    const info = await described(silent.data, "silent.mp4");
    expect(info).not.toMatch(/Audio:/);
    expect(info).toMatch(/Video: h264/);
    expect(silent.mimeType).toBe("video/mp4");
    expect(silent.durationSeconds).toBeGreaterThan(3.5);
    const both = await editVideo(original, { trim: { start: 1, end: 2.5 }, mute: true, boxes: [{ x: 0, y: 0, width: 0.5, height: 0.5 }] });
    expect(await described(both.data, "both.mp4")).not.toMatch(/Audio:/);
    expect(both.durationSeconds).toBeLessThan(1.7);
  }, 60_000);

  it("is only made from a video, and only when something is asked", async () => {
    const photo = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#468" } }).jpeg().toBuffer();
    await expect(editVideo(photo, { mute: true })).rejects.toBeInstanceOf(MediaError);
    await expect(editVideo(await steppedVideo("idle.mp4", 2), {})).rejects.toBeInstanceOf(MediaError);
  }, 60_000);
});

describe("uploading a video to trim", () => {
  it("is not shown until the trimmed copy is made; then the whole one is gone, and the post can say what was kept", async () => {
    const saved = await saveUpload(reporter, await steppedVideo("upload.mp4"), { videoEdits: { trim: { start: 1, end: 3 }, mute: true } });
    expect(saved.status).toBe("PROCESSING");
    const [job] = await db.job.findMany({ where: { type: BLUR_JOB } });
    expect(job.payload).toEqual({ mediaId: saved.id, trim: { start: 1, end: 3 }, mute: true });
    const whole = await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } });
    expect([whole.status, whole.edits, whole.faceBlurRequested]).toEqual(["PROCESSING", "trim,mute", false]);
    expect(whole.trimmedFrom).toBeGreaterThan(3.5);

    await editQueuedVideo(saved.id, job.payload as Record<string, unknown>);
    const done = await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } });
    expect([done.status, done.edits, done.faceBlurApplied, done.mimeType]).toEqual(["READY", "trim,mute", false, "video/mp4"]);
    expect(done.durationSeconds).toBeGreaterThan(1.8);
    expect(done.durationSeconds).toBeLessThan(2.2);
    expect(await getStorage().get(whole.storageKey)).toBeNull();   // the whole video, deleted
    expect(await described((await getStorage().get(done.storageKey))!, "stored.mp4")).not.toMatch(/Audio:/);
    expect(videoEditsSentence(done.edits!.split(","), done)).toBe("Trimmed by the reporter to 0:02 of a 0:04 recording, and its sound taken off.");

    await editQueuedVideo(saved.id, job.payload as Record<string, unknown>);   // (run twice: nothing more happens)
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } })).storageKey).toBe(done.storageKey);
  }, 60_000);

  it("is deleted, never shown whole, when the copy cannot be made or what was asked is lost", async () => {
    for (const [name, payload] of [
      ["trim lost", { trim: "nonsense" }],
      ["nothing asked", {}],
      ["boxes lost", { boxes: "nonsense", mute: true }],
    ] as const) {
      const saved = await saveUpload(reporter, await steppedVideo(`${name}.mp4`, 2), { videoEdits: { trim: null, mute: true } });
      const { storageKey } = await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } });
      await editQueuedVideo(saved.id, { mediaId: saved.id, ...payload });
      expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } })).status, name).toBe("FAILED");
      expect(await getStorage().get(storageKey), name).toBeNull();
    }
    const failing = await saveUpload(reporter, await steppedVideo("fails.mp4", 2), { videoEdits: { trim: { start: 0.5, end: 1.8 }, mute: false } });
    await editQueuedVideo(failing.id, { trim: { start: 0.5, end: 1.8 } }, async () => {
      throw new MediaError("could not");
    });
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: failing.id } })).status).toBe("FAILED");
  }, 60_000);

  it("is refused for a photo, a part after the end, or more than three minutes kept; all of it kept is no trim", async () => {
    const photo = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#468" } }).jpeg().toBuffer();
    await expect(saveUpload(reporter, photo, { videoEdits: { trim: null, mute: true } })).rejects.toThrow(/Only a video/);
    await expect(saveUpload(reporter, await steppedVideo("short.mp4", 2), { videoEdits: { trim: { start: 5, end: 8 }, mute: false } })).rejects.toThrow(/after the video ends/);
    const long = await steppedVideo("long.mp4", 200, { rate: 1, size: 32 });
    await expect(saveUpload(reporter, long, { videoEdits: { trim: { start: 5, end: 195 }, mute: false } })).rejects.toThrow(/up to 3 minutes/);
    const kept = await saveUpload(reporter, long, { videoEdits: { trim: { start: 5, end: 65 }, mute: false } });
    expect(kept.status).toBe("PROCESSING");   // (a minute of a long recording is fine)
    const all = await saveUpload(reporter, await steppedVideo("all.mp4", 2), { videoEdits: { trim: { start: 0, end: 2 }, mute: false } });
    expect(all.status).toBe("READY");
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: all.id } })).edits).toBeNull();
  }, 120_000);
});
