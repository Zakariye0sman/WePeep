// Blurring faces in a video: reporter safety for the people filmed, not only the person filming.
//
// The reporter marks each face on a frame of the video in the browser (components/composer/video-blur.tsx). A browser
// cannot re-encode a whole video reliably, so the marked areas are sent with the video and the server makes the
// blurred copy: every frame is re-encoded with those parts replaced by coarse blocks. The unblurred copy is deleted as
// soon as the blurred one is stored (lib/media/upload.ts), and nothing is shown before then.
//
// The areas stay where they were drawn for the whole video. Nothing follows a face that moves: the reporter is told
// so and checks the video through before uploading.
//
// The same job trims a video and takes off its sound (lib/media/video-edits.ts), in the same pass: what the reporter cut away
// is not kept either. A trim re-encodes what is kept, so that it starts and ends where it was asked to, not at the
// nearest whole picture the video happens to store; sound taken off alone copies the picture as it is.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { MediaError, type Processed, describeVideo, readVideoInfo, runFfmpeg, sniff } from "@/lib/media/process";
import { VIDEO_EDIT_MAX_SECONDS, type Trim } from "@/lib/media/video-edits";

/** An area to blur, as fractions of the picture (0 to 1) measured from its top left, the right way up. */
export type BlurBox = { x: number; y: number; width: number; height: number };

/** The background job that makes a video's blurred, trimmed or silent copy (its name is from when it only blurred). */
export const BLUR_JOB = "media.blur";
export const BLUR_MAX_BOXES = 20;
/** Re-encoding every frame takes a while: faces are blurred in videos up to this long. */
export const BLUR_MAX_SECONDS = VIDEO_EDIT_MAX_SECONDS;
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

/** The last step of every re-made video: at most LONGEST_SIDE on its longer side, square pixels, the usual colours. */
function fitted(frame: { width: number; height: number }): string {
  const shrink = Math.min(1, LONGEST_SIDE / Math.max(frame.width, frame.height));
  return `scale=${Math.max(2, evenDown(frame.width * shrink))}:${Math.max(2, evenDown(frame.height * shrink))},setsar=1,format=yuv420p`;
}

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
  const parts = [`[0:v]split=${areas.length + 1}[base]${areas.map((_, index) => `[s${index}]`).join("")}`];
  // each area: cut out, shrunk to a few blocks (each the average of what it covers), and blown up again without smoothing
  areas.forEach((area, index) => {
    parts.push(`[s${index}]crop=${area.width}:${area.height}:${area.x}:${area.y},scale=${area.across}:${area.down}:flags=area,scale=${area.width}:${area.height}:flags=neighbor[p${index}]`);
  });
  // ...and laid back over the picture where it was cut from
  areas.forEach((area, index) => {
    parts.push(`[${index === 0 ? "base" : `o${index - 1}`}][p${index}]overlay=${area.x}:${area.y}[o${index}]`);
  });
  parts.push(`[o${areas.length - 1}]${fitted(frame)}[v]`);
  return parts.join(";");
}

/** The size of a video's pictures as they are shown (a phone video filmed on its side is measured upright). */
export async function frameSize(file: string): Promise<{ width: number; height: number } | null> {
  // (ffmpeg turns the pictures upright before filtering them, so the first filtered picture has the shown size)
  const { stderr } = await runFfmpeg(["-hide_banner", "-nostdin", "-i", file, "-map", "0:v:0", "-frames:v", "1", "-vf", "showinfo", "-f", "null", "-"], { timeoutMs: 60_000 });
  const size = /\bs:(\d+)x(\d+)/.exec(stderr);
  return size ? { width: Number(size[1]), height: Number(size[2]) } : null;
}

/** What the site is to do to a video: blur these areas, keep only this part, take off its sound. */
export type VideoPlan = { boxes?: BlurBox[] | null; trim?: Trim | null; mute?: boolean };

const seconds = (value: number) => value.toFixed(3);

/**
 * The video as the reporter asked for it, with no metadata. Blurred or trimmed, it is re-encoded as MP4 (H.264, with
 * AAC sound unless the sound is taken off), the right way up; with only its sound taken off, its picture is copied as
 * it is, in the container it came in. Throws MediaError when it cannot be done.
 */
export async function editVideo(input: Buffer, plan: VideoPlan): Promise<Processed> {
  const sniffed = sniff(input);
  if (sniffed?.kind !== "VIDEO") throw new MediaError("Only a video can be changed this way.");
  const boxes = plan.boxes?.length ? plan.boxes : null;
  const trim = plan.trim ?? null;
  const mute = plan.mute === true;
  if (!boxes && !trim && !mute) throw new MediaError("Nothing was asked of that video.");
  const remake = Boolean(boxes || trim);
  const out = remake ? { extension: "mp4", mimeType: "video/mp4" } : { extension: sniffed.extension, mimeType: sniffed.mimeType };
  const work = await mkdtemp(path.join(tmpdir(), "prosophic-blur-"));
  const source = path.join(work, `in.${sniffed.extension}`);
  const target = path.join(work, `out.${out.extension}`);
  try {
    await writeFile(source, input);
    const info = readVideoInfo(await describeVideo(source));
    const kept = trim ? trim.end - trim.start : (info.durationSeconds ?? 0);
    if (remake && kept > VIDEO_EDIT_MAX_SECONDS + 1) {
      throw new MediaError(boxes ? `Faces can be blurred in videos up to ${BLUR_MAX_SECONDS / 60} minutes long.` : `A trimmed video can be up to ${VIDEO_EDIT_MAX_SECONDS / 60} minutes long.`);
    }
    if (trim && info.durationSeconds && trim.start >= info.durationSeconds) throw new MediaError("That part is after the video ends.");
    const frame = remake ? await frameSize(source) : null;
    if (remake && !frame) throw new MediaError("That video could not be read.");
    const args = [
      "-hide_banner", "-nostdin", "-y",
      // (before the input: read from there, and decoded from the picture before it, so it starts exactly there)
      ...(trim ? ["-ss", seconds(trim.start), "-t", seconds(trim.end - trim.start)] : []),
      "-i", source,
    ];
    if (frame) {
      args.push(
        "-filter_complex", boxes ? blurFilterGraph(boxes, frame) : `[0:v]${fitted(frame)}[v]`,
        "-map", "[v]",
        ...(mute ? ["-an"] : ["-map", "0:a:0?"]),   // the sound, if there is one and it is kept
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
        ...(mute ? [] : ["-c:a", "aac", "-b:a", "128k"]),
        "-map_metadata", "-1", "-map_chapters", "-1",
        "-fflags", "+bitexact", "-flags:v", "+bitexact", "-flags:a", "+bitexact",
        "-movflags", "+faststart",
        target,
      );
    } else {
      args.push(
        "-map", "0:v:0", "-an", "-c", "copy",   // the picture as it is, and no sound
        "-map_metadata", "-1", "-map_chapters", "-1",
        "-fflags", "+bitexact", "-flags:v", "+bitexact",
        ...(out.extension === "mp4" ? ["-movflags", "+faststart"] : []),
        target,
      );
    }
    const result = await runFfmpeg(args, { timeoutMs: remake ? TIME_LIMIT_MS : 2 * 60 * 1000 });
    if (result.code !== 0) throw new MediaError(boxes ? "Faces could not be blurred in that video." : "That video could not be made as asked.");
    const data = await readFile(target);
    return { kind: "VIDEO", mimeType: out.mimeType, extension: out.extension, data, ...readVideoInfo(await describeVideo(target)), metadataStripped: true };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** The video with these areas blurred in every frame (editVideo, with nothing else asked). */
export function blurVideo(input: Buffer, boxes: BlurBox[]): Promise<Processed> {
  return editVideo(input, { boxes });
}
