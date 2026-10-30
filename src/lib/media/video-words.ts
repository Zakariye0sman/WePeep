// Words on a video (the owner's spec, 29 October 2026: "Basic editing: trim, combine clips, text labels, captions"):
// captions along its foot and labels at its top, each for a stretch of it, written by the reporter before it is posted
// (components/media/video-words.tsx). They are not burned into the footage, which stays as it was recorded: they are
// kept beside it (MediaAsset.words) and shown over it as it plays, by the browser itself, as a caption track
// (app/media/[id]/words: WebVTT, the labels placed at the top), so a screen reader and the phone's own caption settings
// use them too, and a viewer can turn them off. Shared by the editor (in the browser) and the site.

export type VideoWord = { at: number; until: number; text: string; top: boolean };

/** How many a video can have, how long each may be, and the shortest stretch one is shown for, in seconds. */
export const WORDS_MAX = 40;
export const WORD_TEXT_MAX = 120;
export const WORD_SHORTEST = 0.5;
/** How long a new one lasts at first, in seconds. */
export const WORD_LENGTH = 3;

const tenths = (seconds: number) => Math.round(seconds * 10) / 10;

/** Words as sent (JSON text, or the list itself): those well formed, in order of time, within the limits. Null: none. */
export function readWords(raw: unknown): VideoWord[] | null {
  let value = raw;
  if (typeof value === "string") {
    if (!value.trim()) return null;
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(value)) return null;
  const words: VideoWord[] = [];
  for (const one of value.slice(0, WORDS_MAX)) {
    if (!one || typeof one !== "object") continue;
    const { at, until, text, top } = one as Record<string, unknown>;
    if (typeof at !== "number" || typeof until !== "number" || !Number.isFinite(at) || !Number.isFinite(until) || typeof text !== "string") continue;
    const said = text.replace(/\s+/g, " ").trim().slice(0, WORD_TEXT_MAX);
    const from = tenths(Math.max(0, at));
    const to = tenths(until);
    if (!said || to - from < WORD_SHORTEST - 0.05) continue;
    words.push({ at: from, until: to, text: said, top: top === true });
  }
  words.sort((one, other) => one.at - other.at || Number(one.top) - Number(other.top));
  return words.length ? words : null;
}

/**
 * The words of a video as published: a trimmed video's moved to the part kept (times from its start), those outside it
 * left out, and none past its end (`length`: how long the published video is, in seconds, when known).
 */
export function wordsWithin(words: readonly VideoWord[] | null, trim: { start: number; end: number } | null, length: number | null): VideoWord[] | null {
  if (!words?.length) return null;
  const shift = trim?.start ?? 0;
  const end = trim ? trim.end - trim.start : length ?? Number.POSITIVE_INFINITY;
  const kept = words
    .map((word) => ({ ...word, at: tenths(Math.max(0, word.at - shift)), until: tenths(Math.min(end, word.until - shift)) }))
    .filter((word) => word.until - word.at >= WORD_SHORTEST - 0.05);
  return kept.length ? kept : null;
}

const stamp = (seconds: number) => {
  const whole = Math.max(0, seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${rest.toFixed(3).padStart(6, "0")}`;
};

/** The words as a WebVTT file: captions where captions go, labels at the top. Text only (never markup). */
export function webVtt(words: readonly VideoWord[]): string {
  // (escaped, so that no word is read as markup, and "-->" can never end a cue's times early)
  const safe = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return ["WEBVTT", "", ...words.flatMap((word, at) => [String(at + 1), `${stamp(word.at)} --> ${stamp(word.until)}${word.top ? " line:8% position:50% align:center" : ""}`, safe(word.text), ""])].join("\n");
}

/** The words showing at a moment of the video. */
export function wordsAt(words: readonly VideoWord[], seconds: number): VideoWord[] {
  return words.filter((word) => seconds >= word.at && seconds < word.until);
}
