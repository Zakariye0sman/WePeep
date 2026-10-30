"use client";

// Whether words put on videos (captions and labels: lib/media/video-words.ts) are shown, on this device: on unless
// switched off (Settings, Appearance; the clips' menu). A video's own player can turn them on or off too.
import { useSyncExternalStore } from "react";

import { CAPTIONS_KEY } from "@/lib/site";

const CHANGED = "prosophic:captions";

export function captionsOn(): boolean {
  try {
    return localStorage.getItem(CAPTIONS_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setCaptions(on: boolean): void {
  try {
    if (on) localStorage.removeItem(CAPTIONS_KEY);
    else localStorage.setItem(CAPTIONS_KEY, "off");
  } catch {
    /* this page only */
  }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(changed: () => void) {
  window.addEventListener(CHANGED, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(CHANGED, changed);
    window.removeEventListener("storage", changed);
  };
}

export function useCaptions(): boolean {
  return useSyncExternalStore(subscribe, captionsOn, () => true);
}
