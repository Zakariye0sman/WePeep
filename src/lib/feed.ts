// A feed of videos, in numbers: which one is in front of the reader, and which one an arrow key goes to. (In a file
// of its own, with nothing from the browser in it, so that it can be tested.)

/** A video is in front of the reader when at least this much of it is on the screen. */
export const IN_FRONT = 0.6;

/** The video most on the screen, if enough of it is: its place in the list, or -1 when none is in front. */
export function inFront(shares: readonly number[], least = IN_FRONT): number {
  let best = -1;
  shares.forEach((share, index) => {
    if (share >= least && (best === -1 || share > shares[best])) best = index;
  });
  return best;
}

/**
 * The video an arrow key goes to (its place in the list, in the order they are on the page), or -1 when there is none
 * that way. From the video in front of the reader (`front`) it is the one after it, or the one before: wherever on
 * the screen that video happens to sit. With none in front, it goes by where each one's middle is on the screen:
 * down, the first whose middle is below the middle of the screen; up, the last whose middle is above it (one already
 * in the middle, within `slack`, is not "the next").
 */
export function videoToward(middles: readonly number[], screenMiddle: number, down: boolean, front = -1, slack = 24): number {
  if (front !== -1) {
    const to = front + (down ? 1 : -1);
    return to >= 0 && to < middles.length ? to : -1;
  }
  if (down) return middles.findIndex((middle) => middle > screenMiddle + slack);
  for (let index = middles.length - 1; index >= 0; index -= 1) {
    if (middles[index] < screenMiddle - slack) return index;
  }
  return -1;
}
