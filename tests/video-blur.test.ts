// Blurring faces in a video. The areas a reporter marks must be blurred in every frame, in the right place even when a
// phone filmed on its side; the unblurred copy must be gone once the blurred one exists; and a video whose faces could
// not be blurred must never be shown instead. Real ffmpeg on videos made here (random noise stands in for a face: it
// is easy to tell noise from blocks), a real (temporary) database and storage folder.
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
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-blur-storage-"));
const { db } = await import("@/lib/db");
const { BLUR_JOB, BLUR_MAX_BOXES, blurFilterGraph, blurVideo, readBlurBoxes } = await import("@/lib/media/blur-video");
const { describeVideo, MediaError } = await import("@/lib/media/process");
const { blurQueuedVideo, saveUpload } = await import("@/lib/media/upload");
const { getStorage } = await import("@/lib/storage");

const ffmpeg = ffmpegPath as string;
let work: string;
let reporter: string;
beforeAll(async () => {
  work = await mkdtemp(path.join(tmpdir(), "prosophic-blur-test-"));
  reporter = (await db.user.create({ data: { email: "reporter@example.test", username: "field_reporter" }, select: { id: true } })).id;
});
afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

/** A short video of random noise, with a title and an artist in its metadata; `rotation` tags it as filmed on its side. */
async function noiseVideo(name: string, options: { width?: number; height?: number; seconds?: number; rate?: number; rotation?: number } = {}): Promise<Buffer> {
  const { width = 160, height = 120, seconds = 1, rate = 10 } = options;
  const file = path.join(work, name);
  const made = spawnSync(ffmpeg, [
    "-hide_banner", "-y",
    "-f", "lavfi", "-i", `nullsrc=s=${width}x${height}:d=${seconds}:r=${rate},geq=lum='random(1)*255':cb=128:cr=128`,
    "-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`,
    "-c:v", "libx264", "-qp", "0", "-c:a", "aac", "-shortest",
    "-metadata", "title=Outside the town hall", "-metadata", "artist=A Named Person",
    file,
  ]);
  expect(made.status, made.stderr?.toString().slice(-400)).toBe(0);
  if (!options.rotation) return readFile(file);
  const turned = path.join(work, `turned-${name}`);
  const tagged = spawnSync(ffmpeg, ["-hide_banner", "-y", "-display_rotation:v:0", String(options.rotation), "-i", file, "-c", "copy", turned]);
  expect(tagged.status, tagged.stderr?.toString().slice(-400)).toBe(0);
  return readFile(turned);
}

/** The first picture of a video, in shades of grey, as it is shown. */
async function firstFrame(video: Buffer): Promise<{ width: number; height: number; at: (x: number, y: number) => number }> {
  const file = path.join(work, `frame-${Math.random().toString(36).slice(2)}.mp4`);
  await writeFile(file, video);
  const png = spawnSync(ffmpeg, ["-hide_banner", "-i", file, "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"], { maxBuffer: 64 * 1024 * 1024 });
  expect(png.status, png.stderr?.toString().slice(-400)).toBe(0);
  const { data, info } = await sharp(png.stdout).greyscale().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, at: (x, y) => data[y * info.width * info.channels + x * info.channels] };
}

/** How different neighbouring pixels are, on average, in a part of the picture: high for noise, near 0 for blocks. */
function roughness(frame: Awaited<ReturnType<typeof firstFrame>>, area: { x: number; y: number; width: number; height: number }): number {
  let total = 0;
  let count = 0;
  for (let y = area.y; y < area.y + area.height; y += 1) {
    for (let x = area.x; x < area.x + area.width - 1; x += 1) {
      total += Math.abs(frame.at(x, y) - frame.at(x + 1, y));
      count += 1;
    }
  }
  return total / count;
}

describe("the areas a reporter marks", () => {
  it("are read as fractions of the picture, kept within it", () => {
    const read = readBlurBoxes(JSON.stringify([{ x: 0.1, y: 0.2, width: 0.3, height: 0.4 }]))!;
    expect(read).toHaveLength(1);
    expect([read[0].x, read[0].y]).toEqual([0.1, 0.2]);
    expect(read[0].width).toBeCloseTo(0.3);
    expect(read[0].height).toBeCloseTo(0.4);
    const [edge] = readBlurBoxes([{ x: -0.2, y: 0.9, width: 0.5, height: 0.5 }])!;
    expect(edge.x).toBe(0);
    expect(edge.y).toBe(0.9);
    expect(edge.width).toBeCloseTo(0.3);
    expect(edge.height).toBeCloseTo(0.1);
  });

  it("are refused whole when anything about them is wrong, so a video is never published unblurred by mistake", () => {
    const one = { x: 0.1, y: 0.1, width: 0.2, height: 0.2 };
    for (const sent of ["", "not json", "{}", "[]", JSON.stringify(Array(BLUR_MAX_BOXES + 1).fill(one)), JSON.stringify([one, { x: 0.5, y: 0.5, width: 0, height: 0.2 }]), JSON.stringify([{ ...one, x: "0.1" }]), JSON.stringify([one, null]), JSON.stringify([{ x: 2, y: 2, width: 1, height: 1 }])]) {
      expect(readBlurBoxes(sent), sent).toBeNull();
    }
  });

  it("become whole, even-numbered pixel areas, rounded outwards, and a large video comes out at 1080p", () => {
    expect(blurFilterGraph([{ x: 0.1, y: 0.25, width: 0.25, height: 0.5 }], { width: 160, height: 120 })).toBe(
      "[0:v]split=2[base][s0];[s0]crop=40:60:16:30,scale=5:8:flags=area,scale=40:60:flags=neighbor[p0];[base][p0]overlay=16:30[o0];[o0]scale=160:120,setsar=1,format=yuv420p[v]",
    );
    const graph = blurFilterGraph([{ x: 0.333, y: 0.333, width: 0.1, height: 0.1 }, { x: 0.9, y: 0.9, width: 0.1, height: 0.1 }], { width: 3840, height: 2160 });
    expect(graph).toContain("[s0]crop=386:218:1278:718,");   // 0.333 x 3840 = 1278.7, down to 1278; the far edge up
    expect(graph).toContain("[o0][p1]overlay=3456:1944[o1]");
    expect(graph.endsWith("[o1]scale=1920:1080,setsar=1,format=yuv420p[v]")).toBe(true);
  });
});

describe("a blurred video", () => {
  it("has the marked area in blocks in every frame, the rest as it was, and no metadata", async () => {
    const original = await noiseVideo("noise.mp4");
    const blurred = await blurVideo(original, [{ x: 0, y: 0, width: 0.5, height: 0.5 }]);
    expect([blurred.kind, blurred.mimeType, blurred.width, blurred.height, blurred.metadataStripped]).toEqual(["VIDEO", "video/mp4", 160, 120, true]);
    expect(blurred.durationSeconds).toBeGreaterThan(0.5);

    const before = await firstFrame(original);
    const after = await firstFrame(blurred.data);
    expect(roughness(before, { x: 0, y: 0, width: 80, height: 60 })).toBeGreaterThan(50);   // (the test video really is noise)
    expect(roughness(after, { x: 0, y: 0, width: 80, height: 60 })).toBeLessThan(8);
    expect(roughness(after, { x: 80, y: 60, width: 80, height: 60 })).toBeGreaterThan(30);

    const file = path.join(work, "blurred.mp4");
    await writeFile(file, blurred.data);
    const described = await describeVideo(file);
    expect(described).toMatch(/Video: h264/);
    expect(described).toMatch(/Audio: aac/);
    for (const leaked of [/A Named Person/, /Outside the town hall/]) expect(described).not.toMatch(leaked);
  }, 60_000);

  it("is blurred where the reporter marked it on the upright picture, when the phone filmed on its side", async () => {
    // stored 160x120 but shown 120x160: the top left quarter of what the reporter saw
    const sideways = await noiseVideo("sideways.mp4", { rotation: 90 });
    const blurred = await blurVideo(sideways, [{ x: 0, y: 0, width: 0.5, height: 0.5 }]);
    const after = await firstFrame(blurred.data);
    expect([after.width, after.height]).toEqual([120, 160]);
    expect(roughness(after, { x: 0, y: 0, width: 60, height: 80 })).toBeLessThan(8);
    expect(roughness(after, { x: 60, y: 80, width: 60, height: 80 })).toBeGreaterThan(30);
    const file = path.join(work, "sideways-blurred.mp4");
    await writeFile(file, blurred.data);
    expect(await describeVideo(file)).not.toMatch(/rotation/);   // upright itself: nothing left to turn it
  }, 60_000);

  it("is only made from a video", async () => {
    const photo = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#468" } }).jpeg().toBuffer();
    await expect(blurVideo(photo, [{ x: 0, y: 0, width: 1, height: 1 }])).rejects.toBeInstanceOf(MediaError);
  });
});

describe("uploading a video with faces to blur", () => {
  const areas = [{ x: 0.25, y: 0.25, width: 0.5, height: 0.5 }];

  it("is not shown until the blurred copy is made, and then the unblurred copy is gone", async () => {
    const saved = await saveUpload(reporter, await noiseVideo("upload.mp4"), { blurBoxes: areas });
    expect(saved.status).toBe("PROCESSING");
    const queued = await db.job.findMany({ where: { type: BLUR_JOB } });
    expect(queued).toHaveLength(1);
    expect(queued[0].payload).toEqual({ mediaId: saved.id, boxes: areas });
    const unblurred = await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } });
    expect([unblurred.status, unblurred.faceBlurRequested, unblurred.faceBlurApplied]).toEqual(["PROCESSING", true, false]);
    expect(await getStorage().get(unblurred.storageKey)).not.toBeNull();

    await blurQueuedVideo(saved.id, queued[0].payload && (queued[0].payload as { boxes: unknown }).boxes);
    const done = await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } });
    expect([done.status, done.faceBlurApplied, done.mimeType]).toEqual(["READY", true, "video/mp4"]);
    expect(done.storageKey).not.toBe(unblurred.storageKey);
    expect(await getStorage().get(unblurred.storageKey)).toBeNull();   // the unblurred copy, deleted
    const stored = (await getStorage().get(done.storageKey))!;
    expect(done.sha256).not.toBe(unblurred.sha256);
    expect(roughness(await firstFrame(stored), { x: 40, y: 30, width: 80, height: 60 })).toBeLessThan(8);

    await blurQueuedVideo(saved.id, areas);   // (run twice: nothing more happens)
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } })).storageKey).toBe(done.storageKey);
  }, 60_000);

  it("is deleted, never shown unblurred, when the blurring fails or the areas are lost", async () => {
    for (const [name, run] of [
      ["fails", (id: string) => blurQueuedVideo(id, areas, async () => { throw new MediaError("could not"); })],
      ["areas lost", (id: string) => blurQueuedVideo(id, "nonsense")],
    ] as const) {
      const saved = await saveUpload(reporter, await noiseVideo(`${name}.mp4`), { blurBoxes: areas });
      const { storageKey } = await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } });
      await run(saved.id);
      const after = await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } });
      expect(after.status, name).toBe("FAILED");
      expect(await getStorage().get(storageKey), name).toBeNull();
    }
  }, 60_000);

  it("is refused for a photo, and for a video longer than three minutes", async () => {
    const photo = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#468" } }).jpeg().toBuffer();
    await expect(saveUpload(reporter, photo, { blurBoxes: areas })).rejects.toThrow(/photo/);
    const long = await noiseVideo("long.mp4", { width: 32, height: 32, seconds: 190, rate: 1 });
    await expect(saveUpload(reporter, long, { blurBoxes: areas })).rejects.toThrow(/up to 3 minutes/);
    expect(await db.mediaAsset.count({ where: { uploaderId: reporter, status: "PROCESSING" } })).toBe(0);
  }, 60_000);

  it("leaves an upload without areas exactly as before: ready at once", async () => {
    const saved = await saveUpload(reporter, await noiseVideo("plain.mp4"));
    expect(saved.status).toBe("READY");
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } })).faceBlurRequested).toBe(false);
  }, 60_000);
});
