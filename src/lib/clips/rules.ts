// What a clip is, in numbers. (In a file of its own, with nothing from the server in it, so that the camera screen in
// the browser and the server check the same limits.)

/** The longest a video clip may be: two minutes (the owner, 14 October 2026). The camera never shows it; the
 * recording simply ends there. */
export const CLIP_MAX_SECONDS = 120;
/** How the camera records one: small enough to send from a phone in the street, clear enough to see what happened. */
export const CLIP_VIDEO_BITS = 2_500_000;
export const CLIP_AUDIO_BITS = 96_000;
/** The post a clip is made to answer ("Respond with footage": the clip quotes it, lib/posts/create.ts), as the camera says it. */
export type ClipAnswer = { id: string; summary: string; by: string };
/** How many clips are fetched at a time as the feed is scrolled. */
export const CLIPS_PER_PAGE = 6;
