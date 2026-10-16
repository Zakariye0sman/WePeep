"use client";

// A small tap felt in the hand as something happens (a like, a save, the camera's shutter, a menu opening): what
// phones' own apps do. Only in the installed app, only where the phone lets a page do it (Android; an iPhone does not),
// never longer than a moment, and never for someone who switched it off (Settings, "Appearance": kept on this device).
import { HAPTICS_KEY } from "@/lib/site";

/** How each feels: a light tap; a firmer one (recording starts, a menu opens); two quick taps (it is done). */
const FEEL = { tap: 8, firm: 16, done: [8, 50, 8] } as const;

export type Feel = keyof typeof FEEL;

/** Whether taps are felt on this device (on unless switched off). */
export function hapticsOn(): boolean {
  try {
    return localStorage.getItem(HAPTICS_KEY) !== "off";
  } catch {
    return true;
  }
}

/** Whether this device can be made to tap at all (in the app). */
export function canBuzz(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
}

export function buzz(feel: Feel = "tap"): void {
  if (document.documentElement.dataset.app !== "1" || !canBuzz() || !hapticsOn()) return;
  try {
    navigator.vibrate(FEEL[feel] as number | number[]);
  } catch {
    /* refused (no touch yet on this page): nothing is felt */
  }
}
