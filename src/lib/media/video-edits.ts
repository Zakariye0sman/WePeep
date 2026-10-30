// What can be done to a video before it is posted (components/media/video-trimmer.tsx): trimmed to the part that matters,
// and its sound taken off. On a site where footage is evidence, a video changed so always says so: on its card
// ("Edited"), on its post ("Trimmed by the reporter to 0:40 of a 1:52 recording"), and in the Content Credentials the
// site signs it with. The site makes the trimmed copy (lib/media/blur-video.ts) and keeps nothing of the rest: a
// reporter may trim away the moment their own face was filmed, or take off a voice that would identify someone (as
// with faces blurred, lib/media/upload.ts). Shared by the trimmer (in the browser) and the site (what an upload asks).

/** The shortest part a video can be trimmed to, in seconds. */
export const TRIM_SHORTEST = 1;
/** The longest part the site re-makes, in seconds: every frame of it is encoded again, which takes a while. */
export const VIDEO_EDIT_MAX_SECONDS = 180;

/** The part kept, in seconds from the start of the recording. */
export type Trim = { start: number; end: number };
/** What is to be done to a video: the part kept (null: all of it), and whether its sound is taken off. */
export type VideoEdits = { trim: Trim | null; mute: boolean };

/** What a changed video says was done to it, in this order (MediaAsset.edits, as for pictures). */
export const VIDEO_EDIT_KINDS = ["join", "trim", "mute"] as const;
/** How many takes can be joined into one video (the camera's "Add a take": lib/media/join-takes.ts). */
export const TAKES_MAX = 10;
export type VideoEditKind = (typeof VIDEO_EDIT_KINDS)[number];

const hundredths = (seconds: number) => Math.round(seconds * 100) / 100;

/** A trim as sent: two times, the end after the start by a second at least. Null when anything about it is wrong. */
export function readTrim(raw: unknown): Trim | null {
  if (!raw || typeof raw !== "object") return null;
  const { start, end } = raw as Record<string, unknown>;
  if (typeof start !== "number" || typeof end !== "number" || !Number.isFinite(start) || !Number.isFinite(end)) return null;
  const trim = { start: hundredths(Math.max(0, start)), end: hundredths(end) };
  return trim.end - trim.start >= TRIM_SHORTEST - 0.005 ? trim : null;
}

/**
 * What an upload asks to be done to its video (JSON text, or the object itself). Undefined: nothing. Null: it asked
 * for something that cannot be read, and then nothing is stored, so that a video is never published whole, or with
 * its sound, because what was asked did not arrive properly.
 */
export function readVideoEdits(raw: unknown): VideoEdits | null | undefined {
  let value = raw;
  if (typeof value === "string") {
    if (!value.trim()) return undefined;
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (value == null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) return null;
  const { trim: rawTrim, mute } = value as Record<string, unknown>;
  if (mute !== undefined && typeof mute !== "boolean") return null;
  const trim = rawTrim == null ? null : readTrim(rawTrim);
  if (rawTrim != null && !trim) return null;
  return trim || mute ? { trim, mute: mute === true } : undefined;
}

/** The kinds a video's edits are recorded as. */
export function videoEditKinds(edits: VideoEdits | null | undefined, joined = false): VideoEditKind[] {
  return VIDEO_EDIT_KINDS.filter((kind) => (kind === "join" ? joined : kind === "trim" ? Boolean(edits?.trim) : Boolean(edits?.mute)));
}

/** Seconds as a clock: "0:07", "1:52", "1:02:03". */
export function clock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const [hours, minutes, rest] = [Math.floor(whole / 3600), Math.floor((whole % 3600) / 60), whole % 60];
  const two = (value: number) => String(value).padStart(2, "0");
  return hours ? `${hours}:${two(minutes)}:${two(rest)}` : `${minutes}:${two(rest)}`;
}

/** The edits, as the post says them: "Trimmed by the reporter to 0:40 of a 1:52 recording, and its sound taken off." */
export function videoEditsSentence(kinds: readonly string[], lengths: { trimmedFrom: number | null; durationSeconds: number | null }): string {
  const trimmed = kinds.includes("trim");
  const muted = kinds.includes("mute");
  const of = lengths.trimmedFrom && lengths.durationSeconds ? ` to ${clock(lengths.durationSeconds)} of a ${clock(lengths.trimmedFrom)} recording` : "";
  if (kinds.includes("join")) return `Joined from several takes${trimmed ? ", and trimmed," : ""} by the reporter${muted ? ", and its sound taken off" : ""}.`;
  if (trimmed && muted) return `Trimmed by the reporter${of}, and its sound taken off.`;
  if (trimmed) return `Trimmed by the reporter${of}.`;
  if (muted) return "Its sound was taken off by the reporter.";
  return "It was edited by the reporter.";
}
