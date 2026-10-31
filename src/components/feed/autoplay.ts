"use client";

// Whether videos play by themselves on this device (the owner's list, 15 October 2026: "autoplay or data saver"):
// as the reader chose in Settings, "Appearance" (kept on this device), and never where the phone asks to save data
// (its own Data Saver). Off, a video waits to be tapped: on Home's cards and in the clips.
import { calmOn } from "@/components/settings/calm";
import { AUTOPLAY_KEY, LOW_DATA_KEY } from "@/lib/site";

export function autoplayChosen(): boolean {
  try {
    return localStorage.getItem(AUTOPLAY_KEY) !== "off";
  } catch {
    return true;
  }
}

/** The phone asks pages to use less data (Chrome's Data Saver, Android's own). */
export function savingData(): boolean {
  return typeof navigator !== "undefined" && Boolean((navigator as { connection?: { saveData?: boolean } }).connection?.saveData);
}

function usingLessData(): boolean {
  try {
    return localStorage.getItem(LOW_DATA_KEY) === "on";
  } catch {
    return false;
  }
}

/** And never in Calm mode (components/settings/calm.tsx), or using less data (components/feed/low-data.ts). */
export function autoplayOn(): boolean {
  return autoplayChosen() && !savingData() && !calmOn() && !usingLessData();
}
