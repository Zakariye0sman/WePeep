"use client";

// Calm mode (the owner's spec, 29 October 2026, one of "the ones that would stand out most": "Calm mode: text and photo
// summaries, no autoplay, and blurred graphic content by default, for people who want news without being
// overwhelmed"). Kept on this device (CALM_KEY), put on the page before it is drawn (lib/site/index.ts, TEXT_BOOT:
// data-calm on <html>), and switched in Settings or from Home. While it is on:
// - no video plays by itself, on Home's cards or in the clips (components/feed/autoplay.ts);
// - pictures and videos of injury, violence or death stay covered, whatever Settings say (components/posts/sensitive-cover.tsx);
// - counts of likes and views are not shown, nor the "New posts" button (globals.css, html[data-calm]);
// - Home says it is on, with the way to turn it off.
import { useSyncExternalStore } from "react";

import { CALM_KEY } from "@/lib/site";
import { useT } from "@/components/shell/language";

const listeners = new Set<() => void>();
function subscribe(changed: () => void) {
  listeners.add(changed);
  return () => listeners.delete(changed);
}

/** Whether Calm mode is on, on this device. */
export function calmOn(): boolean {
  return typeof document !== "undefined" && document.documentElement.dataset.calm === "1";
}

export function setCalm(on: boolean): void {
  try {
    if (on) localStorage.setItem(CALM_KEY, "on");
    else localStorage.removeItem(CALM_KEY);
  } catch {
    /* private mode: on for this page only */
  }
  if (on) document.documentElement.dataset.calm = "1";
  else delete document.documentElement.dataset.calm;
  for (const changed of listeners) changed();
}

/** Calm mode, as a component sees it (off on the server, and in the first draw, then as the device has it). */
export function useCalm(): boolean {
  return useSyncExternalStore(subscribe, calmOn, () => false);
}

const LEAF = (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 19c0-8 5-13 14-14 0 9-5 14-13 14zM5 19l7-7" />
  </svg>
);

/** The switch: a row in Settings ("look" "row"), or a small button by Home's tabs ("button"). */
export function CalmToggle({ look = "row" }: { look?: "row" | "button" }) {
  const t = useT();
  const on = useCalm();
  if (look === "button") {
    return (
      <button type="button" className="button button-small shrink-0" aria-pressed={on} onClick={() => setCalm(!on)} title={on ? "Calm mode is on: turn it off" : "Calm mode: no videos playing by themselves, upsetting pictures covered, no counts"}>
        {LEAF}
        {t("Calm")}
      </button>
    );
  }
  return (
    <label className="mt-3 flex items-center justify-between gap-3">
      <span>
        Calm mode
        <span className="block text-sm text-ink-soft">Words and pictures first: no video plays by itself, upsetting pictures stay covered, and likes and views are not counted out.</span>
      </span>
      <input type="checkbox" className="h-5 w-5 shrink-0 accent-[var(--brand)]" checked={on} onChange={(event) => setCalm(event.target.checked)} />
    </label>
  );
}

/** On Home while Calm mode is on: that it is, and the way out. */
export function CalmNote() {
  const on = useCalm();
  if (!on) return null;
  return (
    <p className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface px-3 py-2 text-sm" role="status" data-calm-note>
      <span className="flex items-center gap-2">{LEAF} Calm mode is on: nothing plays by itself, and upsetting pictures stay covered.</span>
      <button type="button" className="link" onClick={() => setCalm(false)}>Turn it off</button>
    </p>
  );
}
