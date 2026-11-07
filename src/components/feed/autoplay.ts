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

type Connection = { saveData?: boolean; effectiveType?: string; addEventListener?: (type: "change", listener: () => void) => void; removeEventListener?: (type: "change", listener: () => void) => void };
const connection = () => (typeof navigator === "undefined" ? undefined : (navigator as { connection?: Connection }).connection);

/** The phone asks pages to use less data (Chrome's Data Saver, Android's own). */
export function savingData(): boolean {
  return Boolean(connection()?.saveData);
}

/**
 * The connection is slow, as the phone measures it (the owner, 7 November 2026: less data by itself on a slow
 * connection, with a note: components/feed/slow-note.tsx). Only where the phone says (Chrome, Android).
 */
export function slowConnection(): boolean {
  return ["slow-2g", "2g", "3g"].includes(connection()?.effectiveType ?? "");
}

/** Told when the connection's speed changes, or it goes or comes back. */
export function subscribeConnection(changed: () => void): () => void {
  const watched = connection();
  watched?.addEventListener?.("change", changed);
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return () => {
    watched?.removeEventListener?.("change", changed);
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
  };
}

function usingLessData(): boolean {
  try {
    return localStorage.getItem(LOW_DATA_KEY) === "on";
  } catch {
    return false;
  }
}

/** A teen's account: nothing plays by itself, whatever is chosen (lib/accounts/teens.ts; the mark is on <html>, app/layout.tsx). */
const teenAccount = () => typeof document !== "undefined" && document.documentElement.dataset.teen === "1";

/** And never in Calm mode (components/settings/calm.tsx), or using less data (components/feed/low-data.ts). */
export function autoplayOn(): boolean {
  return autoplayChosen() && !teenAccount() && !savingData() && !slowConnection() && !calmOn() && !usingLessData();
}
