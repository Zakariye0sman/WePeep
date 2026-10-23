// What a story is, in numbers and words (lib/stories/index.ts has the rest). In a file of its own, with nothing of the
// server's in it, so that the screens that run in the browser (the camera, the viewer, the Inbox) say the same.

/** How long a story is up: a day (as stories are everywhere). Then it is gone, with its picture or video. */
export const STORY_HOURS = 24;
/** How long a picture, or words alone, stay on the screen before the next story (a video plays to its end). */
export const STORY_SECONDS = 6;
/** The words on a story: on a picture or a video, or alone on a colour. */
export const STORY_TEXT_MAX = 200;
/** The colours words alone can stand on (the site's green first). */
export const STORY_BACKGROUNDS = ["#038245", "#14120f", "#1e40af", "#b45309", "#be185d", "#6d28d9"] as const;

/**
 * The line in the thought cloud over one's own picture in the Inbox (the owner, 22 October 2026: "a imaginary thought
 * cloud with text like what's on your mind? or something similar that changes daily"): one a day, in turn, the same for
 * everyone on the same day. Tapped, it starts a story of words.
 */
export const PROMPTS = [
  "What's on your mind?",
  "What did you see today?",
  "What's happening where you are?",
  "What should people near you know?",
  "What surprised you today?",
  "What's the street like right now?",
  "What are you watching?",
] as const;

export function promptFor(date: Date): string {
  const day = Math.floor(date.getTime() / 86_400_000);
  return PROMPTS[((day % PROMPTS.length) + PROMPTS.length) % PROMPTS.length];
}

/** A story's picture or video, as the screens that show it need it. */
export type StoryMedia = { id: string; kind: "IMAGE" | "VIDEO"; width: number | null; height: number | null; durationSeconds: number | null };

/** The story a duet answers, as the camera shows it beside the one being recorded. */
export type DuetOf = { id: string; media: StoryMedia | null; text: string | null; background: string | null; by: string };

/** A colour for a story of words: one of the list, or the first. */
export function backgroundOf(asked: string | null | undefined): string {
  return STORY_BACKGROUNDS.find((colour) => colour === asked) ?? STORY_BACKGROUNDS[0];
}
