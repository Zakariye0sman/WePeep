// How fast a video plays: the clips' choices (components/clips/clip-feed.tsx) and a post's videos
// (components/media/media-extras.tsx), one press to the next.
export const SPEEDS = [1, 1.5, 2, 0.5];
export const nextSpeed = (now: number) => SPEEDS[(SPEEDS.indexOf(now) + 1) % SPEEDS.length];
export const speedWord = (speed: number) => `${speed}×`;
