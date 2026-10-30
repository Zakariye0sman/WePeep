// Joining takes into one video (the owner's spec, 29 October 2026: "Basic editing: trim, combine clips, text labels,
// captions"). The camera's "Add a take" records again after a take, and the takes are posted as one video: a phone
// cannot join recordings reliably, so they go up together and the server joins them (the same job that blurs and trims:
// lib/media/upload.ts, editQueuedVideo), in the order they were taken. Each is fitted into the first one's frame (a take
// recorded the other way round is not stretched: it is fitted in, with black at its sides), at one frame rate, and one
// with no sound is joined with silence, so that the sound stays with its pictures. What is joined is re-encoded as MP4,
// with nothing of any take's metadata; the takes as they arrived are deleted once it is made, and the post says it was
// joined ("Joined from several takes by the reporter").
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { frameSize } from "@/lib/media/blur-video";
import { MediaError, type Processed, describeVideo, readVideoInfo, runFfmpeg, sniff } from "@/lib/media/process";
import { TAKES_MAX, VIDEO_EDIT_MAX_SECONDS } from "@/lib/media/video-edits";

/** The joined video is no larger than this on its longer side (1080p), as a blurred or trimmed one. */
const LONGEST_SIDE = 1920;
const FRAMES_PER_SECOND = 30;
const TIME_LIMIT_MS = 8 * 60 * 1000;

const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);

/** The frame every take is fitted into: the first one's, no larger than LONGEST_SIDE, in even numbers (H.264 asks it). */
export function joinedFrame(first: { width: number; height: number }): { width: number; height: number } {
  const scale = Math.min(1, LONGEST_SIDE / Math.max(first.width, first.height));
  return { width: even(first.width * scale), height: even(first.height * scale) };
}

/** The filter that fits each take into the frame and joins them, with silence under a take with no sound of its own. */
export function joinFilterGraph(takes: { sound: boolean; seconds: number }[], frame: { width: number; height: number }): string {
  const parts: string[] = [];
  takes.forEach((take, at) => {
    parts.push(`[${at}:v]scale=${frame.width}:${frame.height}:force_original_aspect_ratio=decrease,pad=${frame.width}:${frame.height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${FRAMES_PER_SECOND},format=yuv420p[v${at}]`);
    parts.push(take.sound
      ? `[${at}:a]aresample=48000,aformat=channel_layouts=stereo[a${at}]`
      : `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=duration=${take.seconds.toFixed(3)}[a${at}]`);
  });
  parts.push(`${takes.map((_, at) => `[v${at}][a${at}]`).join("")}concat=n=${takes.length}:v=1:a=1[v][a]`);
  return parts.join(";");
}

/** The takes as one video, in this order. Throws MediaError when they cannot be joined. */
export async function joinTakes(inputs: Buffer[]): Promise<Processed> {
  if (inputs.length < 2) throw new MediaError("There is nothing to join.");
  if (inputs.length > TAKES_MAX) throw new MediaError(`Up to ${TAKES_MAX} takes can be joined.`);
  const work = await mkdtemp(path.join(tmpdir(), "prosophic-join-"));
  try {
    const takes: { file: string; sound: boolean; seconds: number }[] = [];
    for (const [at, input] of inputs.entries()) {
      const sniffed = sniff(input);
      if (sniffed?.kind !== "VIDEO") throw new MediaError("Only videos can be joined.");
      const file = path.join(work, `take-${at}.${sniffed.extension}`);
      await writeFile(file, input);
      const described = await describeVideo(file);
      if (!/Stream #\S+.*: Video:/.test(described)) throw new MediaError("A take has no picture.");
      takes.push({ file, sound: /Stream #\S+.*: Audio:/.test(described), seconds: readVideoInfo(described).durationSeconds ?? 0 });
    }
    const total = takes.reduce((sum, take) => sum + take.seconds, 0);
    if (total > VIDEO_EDIT_MAX_SECONDS + 1) throw new MediaError(`Joined, the takes can be up to ${VIDEO_EDIT_MAX_SECONDS / 60} minutes long.`);
    const first = await frameSize(takes[0].file);
    if (!first) throw new MediaError("That video could not be read.");
    const target = path.join(work, "joined.mp4");
    const result = await runFfmpeg([
      "-hide_banner", "-nostdin", "-y",
      ...takes.flatMap((take) => ["-i", take.file]),
      "-filter_complex", joinFilterGraph(takes, joinedFrame(first)),
      "-map", "[v]", "-map", "[a]",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
      "-c:a", "aac", "-b:a", "128k",
      "-map_metadata", "-1", "-map_chapters", "-1",
      "-fflags", "+bitexact", "-flags:v", "+bitexact", "-flags:a", "+bitexact",
      "-movflags", "+faststart",
      target,
    ], { timeoutMs: TIME_LIMIT_MS });
    if (result.code !== 0) throw new MediaError("The takes could not be joined.");
    const data = await readFile(target);
    return { kind: "VIDEO", mimeType: "video/mp4", extension: "mp4", data, ...readVideoInfo(await describeVideo(target)), metadataStripped: true };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
