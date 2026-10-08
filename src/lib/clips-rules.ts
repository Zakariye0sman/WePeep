// What a clip is, in numbers. (In a file of its own, with nothing from the server in it, so that the camera screen in
// the browser and the server check the same limits.)

/** A clip is at most a minute long. */
export const CLIP_MAX_SECONDS = 60;
/** How the camera records one: small enough to send from a phone in the street, clear enough to see what happened. */
export const CLIP_VIDEO_BITS = 2_500_000;
export const CLIP_AUDIO_BITS = 96_000;
/** How many clips are fetched at a time as the feed is scrolled. */
export const CLIPS_PER_PAGE = 6;
