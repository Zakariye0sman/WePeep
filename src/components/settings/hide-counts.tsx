"use client";

// Hiding like and follower counts (the owner, 7 November 2026, as Instagram offers it): kept on this device
// (HIDE_COUNTS_KEY), put on the page before it is drawn (lib/site/index.ts TEXT_BOOT: data-hide-counts on <html>). What it
// hides is what Calm mode hides of them (globals.css, [data-counts]: likes and views), and a profile's followers and
// following.
import { useT } from "@/components/shell/language";
import { useSyncExternalStore } from "react";

import { HIDE_COUNTS_KEY } from "@/lib/site";

const CHANGED = "wepeop:hide-counts";

function subscribe(changed: () => void) {
  window.addEventListener(CHANGED, changed);
  return () => window.removeEventListener(CHANGED, changed);
}

const hidden = () => document.documentElement.dataset.hideCounts === "1";

function setHidden(on: boolean) {
  try {
    if (on) localStorage.setItem(HIDE_COUNTS_KEY, "on");
    else localStorage.removeItem(HIDE_COUNTS_KEY);
  } catch {
    /* this page only */
  }
  if (on) document.documentElement.dataset.hideCounts = "1";
  else delete document.documentElement.dataset.hideCounts;
  window.dispatchEvent(new Event(CHANGED));
}

export function HideCountsToggle() {
  const t = useT();
  const on = useSyncExternalStore(subscribe, hidden, () => false);
  return (
    <label className="mt-3 flex items-center justify-between gap-3" data-hide-counts-setting>
      <span>
        {t("Hide like and follower counts")}
        <span className="block text-sm text-ink-soft">{t("No numbers of likes, views or followers on posts and profiles. Kept on this device.")}</span>
      </span>
      <input type="checkbox" className="h-5 w-5 shrink-0 accent-[var(--brand)]" checked={on} onChange={(event) => setHidden(event.target.checked)} />
    </label>
  );
}
