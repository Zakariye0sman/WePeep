// Joining takes into one video (the camera's "Add a take"; lib/media/join-takes.ts). What must hold: the takes go up
// together and nothing is shown until they are joined; they are joined in the order taken, fitted into the first one's
// frame, a take with no sound joined with silence; the takes apart are deleted once the video is made; the post says it
// was joined, and so do its Content Credentials. Real ffmpeg on videos made here, a real (temporary) database and
// storage folder.
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import ffmpegPath from "ffmpeg-static";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-join-storage-"));
const { db } = await import("@/lib/db");
const { BLUR_JOB } = await import("@/lib/media/blur-video");
const { describeVideo, MediaError } = await import("@/lib/media/process");
const { editQueuedVideo, saveUpload } = await import("@/lib/media/upload");
const { joinFilterGraph, joinedFrame } = await import("@/lib/media/join-takes");
const { publishedManifest } = await import("@/lib/media/provenance");
const { getStorage } = await import("@/lib/storage");
const { TAKES_MAX, videoEditKinds, videoEditsSentence } = await import("@/lib/media/video-edits");

const ffmpeg = ffmpegPath as string;
let work: string;
let reporter: string;
beforeAll(async () => {
  work = await mkdtemp(path.join(tmpdir(), "prosophic-join-test-"));
  reporter = (await db.user.create({ data: { email: "takes@example.test", username: "taking_reporter" }, select: { id: true } })).id;
});
afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

/** A short test video, tall or wide, with a tone or without sound. */
async function take(name: string, seconds: number, options: { width: number; height: number; sound: boolean }): Promise<Buffer> {
  const file = path.join(work, name);
  const made = spawnSync(ffmpeg, [
    "-hide_banner", "-y",
    "-f", "lavfi", "-i", `testsrc=s=${options.width}x${options.height}:d=${seconds}:r=10`,
    ...(options.sound ? ["-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`, "-c:a", "aac", "-shortest"] : []),
    "-c:v", "libx264", "-pix_fmt", "yuv420p",
    "-metadata", "title=Behind the station",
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

describe("joining takes", () => {
  it("fits each take into the first one's frame, with silence under one that has no sound", () => {
    expect(joinedFrame({ width: 1080, height: 1920 })).toEqual({ width: 1080, height: 1920 });
    expect(joinedFrame({ width: 2160, height: 3840 })).toEqual({ width: 1080, height: 1920 });
    expect(joinedFrame({ width: 641, height: 359 })).toEqual({ width: 642, height: 360 });
    const graph = joinFilterGraph([{ sound: true, seconds: 2 }, { sound: false, seconds: 1.5 }], { width: 72, height: 128 });
    expect(graph).toContain("[0:v]scale=72:128:force_original_aspect_ratio=decrease,pad=72:128");
    expect(graph).toContain("[0:a]aresample=48000");
    expect(graph).toContain("anullsrc=channel_layout=stereo:sample_rate=48000,atrim=duration=1.500[a1]");
    expect(graph.endsWith("[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]")).toBe(true);
  });

  it("is said on the post and in its Content Credentials", () => {
    expect(videoEditKinds({ trim: null, mute: false }, true)).toEqual(["join"]);
    expect(videoEditKinds({ trim: { start: 0, end: 2 }, mute: true }, true)).toEqual(["join", "trim", "mute"]);
    expect(videoEditsSentence(["join"], { trimmedFrom: null, durationSeconds: 5 })).toBe("Joined from several takes by the reporter.");
    expect(videoEditsSentence(["join", "trim", "mute"], { trimmedFrom: 8, durationSeconds: 5 })).toBe("Joined from several takes, and trimmed, by the reporter, and its sound taken off.");
    const actions = (publishedManifest({ rewritten: "re-encoded", facesBlurred: false, edits: ["join"], original: null }).assertions as { label: string; data: { actions: { action: string; description?: string }[] } }[])[0].data.actions;
    expect(actions.some((one) => one.description === "Joined from several recordings by the person who made this.")).toBe(true);
  });

  it("goes up together and is shown only once joined: in order, one video, the takes apart deleted", async () => {
    const first = await take("first.mp4", 2, { width: 72, height: 128, sound: true });
    const second = await take("second.mp4", 1, { width: 128, height: 72, sound: false });
    const third = await take("third.mp4", 1, { width: 72, height: 128, sound: true });
    const saved = await saveUpload(reporter, first, { takes: [second, third] });
    expect(saved.status).toBe("PROCESSING");
    const job = await db.job.findFirstOrThrow({ where: { type: BLUR_JOB }, orderBy: { createdAt: "desc" } });
    const payload = job.payload as { mediaId: string; takes: string[] };
    expect(payload.mediaId).toBe(saved.id);
    expect(payload.takes).toHaveLength(2);
    const before = await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } });
    expect(before.edits).toBe("join");

    await editQueuedVideo(saved.id, payload as unknown as Record<string, unknown>);
    const done = await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } });
    expect([done.status, done.mimeType, done.width, done.height, done.edits]).toEqual(["READY", "video/mp4", 72, 128, "join"]);
    expect(done.durationSeconds).toBeGreaterThan(3.7);
    expect(done.durationSeconds).toBeLessThan(4.4);
    const stored = (await getStorage().get(done.storageKey))!;
    const about = await described(stored, "joined.mp4");
    expect(about).toMatch(/Audio:/);
    expect(about).not.toMatch(/Behind the station/);   // (no take's metadata)
    for (const key of [before.storageKey, ...payload.takes]) expect(await getStorage().get(key)).toBeNull();
  }, 120_000);

  it("is refused for more takes than there may be, or anything but videos", async () => {
    const short = await take("short.mp4", 1, { width: 72, height: 128, sound: false });
    await expect(saveUpload(reporter, short, { takes: Array.from({ length: TAKES_MAX }, () => short) })).rejects.toBeInstanceOf(MediaError);
    const picture = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");
    await expect(saveUpload(reporter, short, { takes: [picture] })).rejects.toBeInstanceOf(MediaError);
  }, 60_000);

  it("is deleted, never shown apart, when the takes cannot be joined", async () => {
    const one = await take("one.mp4", 1, { width: 72, height: 128, sound: true });
    const two = await take("two.mp4", 1, { width: 72, height: 128, sound: true });
    const saved = await saveUpload(reporter, one, { takes: [two] });
    const job = await db.job.findFirstOrThrow({ where: { type: BLUR_JOB }, orderBy: { createdAt: "desc" } });
    const payload = job.payload as { mediaId: string; takes: string[] };
    const before = await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } });
    await editQueuedVideo(saved.id, payload as unknown as Record<string, unknown>, undefined, async () => {
      throw new MediaError("The takes could not be joined.");
    });
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } })).status).toBe("FAILED");
    for (const key of [before.storageKey, ...payload.takes]) expect(await getStorage().get(key)).toBeNull();
  }, 60_000);
});
