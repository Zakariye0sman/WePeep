// Clear mode in the clips (the owner, 7 November 2026, as TikTok's "clear display"): the words along the foot, the
// buttons down the side, the sound button and the bar along the top are put away (globals.css, html[data-clips-clear]
// [data-clip-chrome]), and the clip alone is watched, until "Leave clear mode" (components/clips/clip-feed.tsx). Chosen in
// a clip's "…"; for this visit to the clips only.
import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
function subscribe(changed: () => void) {
  listeners.add(changed);
  return () => listeners.delete(changed);
}
const clearOn = () => typeof document !== "undefined" && document.documentElement.dataset.clipsClear === "1";

export function setClear(on: boolean): void {
  if (on) document.documentElement.dataset.clipsClear = "1";
  else delete document.documentElement.dataset.clipsClear;
  for (const changed of listeners) changed();
}

export function useClear(): boolean {
  return useSyncExternalStore(subscribe, clearOn, () => false);
}
