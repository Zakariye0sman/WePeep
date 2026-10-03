// Blurring faces in a video: reporter safety for the people filmed, not only the person filming.
//
// The reporter marks each face on a frame of the video in the browser (components/composer/video-blur.tsx). A browser
// cannot re-encode a whole video reliably, so the marked areas are sent with the video and the server makes the
// blurred copy: every frame is re-encoded with those parts replaced by coarse blocks. The unblurred copy is deleted as
// soon as the blurred one is stored (lib/media/upload.ts), and nothing is shown before then.
//
// The areas stay where they were drawn for the whole video. Nothing follows a face that moves: the reporter is told
// so and checks the video through before uploading.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { MediaError, type Processed, describeVideo, readVideoInfo, runFfmpeg, sniff } from "@/lib/media/process";

/** An area to blur, as fractions of the picture (0 to 1) measured from its top left, the right way up. */
export type BlurBox = { x: number; y: number; width: number; height: number };

export const BLUR_JOB = "media.blur";
export const BLUR_MAX_BOXES = 20;
/** Re-encoding every frame takes a while: faces are blurred in videos up to this long. */
export const BLUR_MAX_SECONDS = 180;
/** The blurred copy is no larger than this on its longer side (1080p), which keeps re-encoding quick. */
const LONGEST_SIDE = 1920;
/** Blocks across the shorter side of an area. Fewer than in a photo: a face moving through coarse blocks frame after
 *  frame gives away more than one still picture does. */
const BLOCKS = 5;
const TIME_LIMIT_MS = 8 * 60 * 1000;

/**
 * The areas a reporter marked, from what the browser sent (JSON text, or the array itself): each kept within the
 * picture. Null when they are missing, malformed or too many, so that a video is never published unblurred because
 * the areas did not arrive properly.
 */
export function readBlurBoxes(raw: unknown): BlurBox[] | null {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(value) || value.length === 0 || value.length > BLUR_MAX_BOXES) return null;
  const boxes: BlurBox[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const { x, y, width, height } = item as Record<string, unknown>;
    if (![x, y, width, height].every((number) => typeof number === "number" && Number.isFinite(number))) return null;
    const left = Math.min(1, Math.max(0, x as number));
    const top = Math.min(1, Math.max(0, y as number));
    const right = Math.min(1, Math.max(0, (x as number) + (width as number)));
    const bottom = Math.min(1, Math.max(0, (y as number) + (height as number)));
    if (right - left <= 0 || bottom - top <= 0) return null;
    boxes.push({ x: left, y: top, width: right - left, height: bottom - top });
  }
  return boxes;
}

const evenDown = (value: number) => Math.max(0, Math.floor(value / 2) * 2);
const evenUp = (value: number) => Math.ceil(value / 2) * 2;

/**
 * The ffmpeg filter graph that blurs these areas in a picture of this size (the size the right way up), and makes the
 * result at most LONGEST_SIDE on its longer side. The output is labelled [v].
 */
export function blurFilterGraph(boxes: BlurBox[], frame: { width: number; height: number }): string {
  const { width: W, height: H } = frame;
  // in whole pixels, on even numbers (the colour in most video is stored at half size, so odd edges would smear),
  // rounded outwards so that a face at the edge of an area is not left showing
  const areas = boxes.map((box) => {
    const x = Math.min(evenDown(box.x * W), Math.max(0, evenDown(W) - 2));
    const y = Math.min(evenDown(box.y * H), Math.max(0, evenDown(H) - 2));
    const width = Math.max(2, Math.min(evenUp((box.x + box.width) * W), evenDown(W)) - x);
    const height = Math.max(2, Math.min(evenUp((box.y + box.height) * H), evenDown(H)) - y);
    const scale = BLOCKS / Math.min(width, height);
    return { x, y, width, height, across: Math.max(1, Math.round(width * scale)), down: Math.max(1, Math.round(height * scale)) };
  });
  const shrink = Math.min(1, LONGEST_SIDE / Math.max(W, H));
  const outWidth = Math.max(2, evenDown(W * shrink));
  const outHeight = Math.max(2, evenDown(H * shrink));

  const parts = [`[0:v]split=${areas.length + 1}[base]${areas.map((_, index) => `[s${index}]`).join("")}`];
  // each area: cut out, shrunk to a few blocks (each the average of what it covers), and blown up again without smoothing
  areas.forEach((area, index) => {
    parts.push(`[s${index}]crop=${area.width}:${area.height}:${area.x}:${area.y},scale=${area.across}:${area.down}:flags=area,scale=${area.width}:${area.height}:flags=neighbor[p${index}]`);
  });
  // ...and laid back over the picture where it was cut from
  areas.forEach((area, index) => {
    parts.push(`[${index === 0 ? "base" : `o${index - 1}`}][p${index}]overlay=${area.x}:${area.y}[o${index}]`);
  });
  parts.push(`[o${areas.length - 1}]scale=${outWidth}:${outHeight},setsar=1,format=yuv420p[v]`);
  return parts.join(";");
}

/** The size of a video's pictures as they are shown (a phone video filmed on its side is measured upright). */
export async function frameSize(file: string): Promise<{ width: number; height: number } | null> {
  // (ffmpeg turns the pictures upright before filtering them, so the first filtered picture has the shown size)
  const { stderr } = await runFfmpeg(["-hide_banner", "-nostdin", "-i", file, "-map", "0:v:0", "-frames:v", "1", "-vf", "showinfo", "-f", "null", "-"], { timeoutMs: 60_000 });
  const size = /\bs:(\d+)x(\d+)/.exec(stderr);
  return size ? { width: Number(size[1]), height: Number(size[2]) } : null;
}

/**
 * The video with these areas blurred in every frame: re-encoded as MP4 (H.264, with AAC sound), the right way up, with
 * no metadata. Throws MediaError when it cannot be done.
 */
export async function blurVideo(input: Buffer, boxes: BlurBox[]): Promise<Processed> {
  const sniffed = sniff(input);
  if (sniffed?.kind !== "VIDEO") throw new MediaError("Only a video can be blurred this way.");
  const work = await mkdtemp(path.join(tmpdir(), "prosophic-blur-"));
  const source = path.join(work, `in.${sniffed.extension}`);
  const target = path.join(work, "out.mp4");
  try {
    await writeFile(source, input);
    const info = readVideoInfo(await describeVideo(source));
    if ((info.durationSeconds ?? 0) > BLUR_MAX_SECONDS + 1) throw new MediaError(`Faces can be blurred in videos up to ${BLUR_MAX_SECONDS / 60} minutes long.`);
    const frame = await frameSize(source);
    if (!frame) throw new MediaError("That video could not be read.");
    const result = await runFfmpeg(
      [
        "-hide_banner", "-nostdin", "-y", "-i", source,
        "-filter_complex", blurFilterGraph(boxes, frame),
        "-map", "[v]", "-map", "0:a:0?",        // the blurred picture and, if there is one, the sound
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
        "-c:a", "aac", "-b:a", "128k",
        "-map_metadata", "-1", "-map_chapters", "-1",
        "-fflags", "+bitexact", "-flags:v", "+bitexact", "-flags:a", "+bitexact",
        "-movflags", "+faststart",
        target,
      ],
      { timeoutMs: TIME_LIMIT_MS },
    );
    if (result.code !== 0) throw new MediaError("Faces could not be blurred in that video.");
    const data = await readFile(target);
    return { kind: "VIDEO", mimeType: "video/mp4", extension: "mp4", data, ...readVideoInfo(await describeVideo(target)), metadataStripped: true };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
