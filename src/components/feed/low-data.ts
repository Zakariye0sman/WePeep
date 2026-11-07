"use client";

// Using less data (the owner's spec, 29 October 2026: "Resumable uploads and low-bandwidth mode"): on this device, in
// Settings, or whenever the phone itself asks to save data. Pictures in the feeds are the small ones, and no video plays
// by itself (components/feed/autoplay.ts).
import { useSyncExternalStore } from "react";

import { savingData, slowConnection, subscribeConnection } from "@/components/feed/autoplay";
import { LOW_DATA_KEY } from "@/lib/site";

const CHANGED = "wepeop:low-data";

export function lowDataChosen(): boolean {
  try {
    return localStorage.getItem(LOW_DATA_KEY) === "on";
  } catch {
    return false;
  }
}

export function setLowData(on: boolean): void {
  try {
    if (on) localStorage.setItem(LOW_DATA_KEY, "on");
    else localStorage.removeItem(LOW_DATA_KEY);
  } catch {
    /* this page only */
  }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(changed: () => void) {
  window.addEventListener(CHANGED, changed);
  const unwatch = subscribeConnection(changed);
  return () => {
    window.removeEventListener(CHANGED, changed);
    unwatch();
  };
}

/** Less data: chosen, asked by the phone, or (by itself, said by components/feed/slow-note.tsx) a slow connection. */
export function useLowData(): boolean {
  return useSyncExternalStore(subscribe, () => lowDataChosen() || savingData() || slowConnection(), () => false);
}
