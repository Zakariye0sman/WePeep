// The keys of a feed of videos, as people know them from other sites: the space bar pauses the video in front of the
// reader and plays it again; the down and up arrows go to the next video and the one before; and, where there are
// feeds side by side (the clips: components/clips/clip-feed.tsx), the left and right arrows go to the feed beside. Used by
// the clips and by the videos on a feed's cards (components/feed/feed-videos.tsx).

/**
 * Listens for those keys until the function it gives back is called. `space` and `arrow` say whether they did
 * anything: when they did not, the key keeps its ordinary meaning (the page scrolls).
 *
 * Left alone: a key pressed while something is being typed, or while a window is open over the page; the space bar
 * for someone going from button to button with the Tab key, who presses buttons with it; and the space bar on a video
 * the reader has clicked into that has controls of its own, which the browser already pauses and plays.
 */
export function watchFeedKeys(keys: { space: () => boolean; arrow: (down: boolean) => boolean; side?: (right: boolean) => boolean }): () => void {
  let tabbing = false;
  let taken = false;
  const onPointer = () => {
    tabbing = false;
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Tab") tabbing = true;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
    if (document.querySelector("dialog[open]")) return;
    if (event.key === " ") {
      if (tabbing && target && ["BUTTON", "A"].includes(target.tagName)) return;
      if (target instanceof HTMLVideoElement && target.controls) return;
      if (event.repeat) {
        if (taken) event.preventDefault();   // (held down: it was this feed's key, and it is not asked again)
        return;
      }
      taken = keys.space();
      if (taken) event.preventDefault();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (keys.arrow(event.key === "ArrowDown")) event.preventDefault();
    } else if ((event.key === "ArrowRight" || event.key === "ArrowLeft") && keys.side) {
      if (keys.side(event.key === "ArrowRight")) event.preventDefault();
    }
  };
  // (some browsers press a button when the space bar comes UP: a press that paused a video must not also do that)
  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key !== " " || !taken) return;
    taken = false;
    event.preventDefault();
  };
  window.addEventListener("pointerdown", onPointer);
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKeyUp);
  return () => {
    window.removeEventListener("pointerdown", onPointer);
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("keyup", onKeyUp);
  };
}
