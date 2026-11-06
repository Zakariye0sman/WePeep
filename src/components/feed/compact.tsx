"use client";

// The compact feed (the owner, 6 November 2026, as Reddit, Google News and Feedly offer it): each post its label, its
// headline, and where and when, for scanning a lot of news fast; a tap opens it whole. Chosen with the chip on Home, kept
// on this device (COMPACT_KEY), put on the page before it is drawn (lib/site/index.ts TEXT_BOOT: data-compact on <html>).
// What a card leaves out then is marked on it (components/posts/post-card.tsx, data-card-more), on Home and Discover's
// list alone (data-compactable): a profile or a post's page is read whole.
import { useSyncExternalStore } from "react";

import { COMPACT_KEY } from "@/lib/site";
import { useT } from "@/components/shell/language";

const listeners = new Set<() => void>();
function subscribe(changed: () => void) {
  listeners.add(changed);
  return () => listeners.delete(changed);
}

const compactOn = () => typeof document !== "undefined" && document.documentElement.dataset.compact === "1";

function setCompact(on: boolean): void {
  try {
    if (on) localStorage.setItem(COMPACT_KEY, "on");
    else localStorage.removeItem(COMPACT_KEY);
  } catch {
    /* private mode: for this page only */
  }
  if (on) document.documentElement.dataset.compact = "1";
  else delete document.documentElement.dataset.compact;
  for (const changed of listeners) changed();
}

/** The chip on Home: headlines only, or whole posts again. */
export function CompactToggle() {
  const t = useT();
  const on = useSyncExternalStore(subscribe, compactOn, () => false);
  return (
    <button type="button" className="button button-small shrink-0" aria-pressed={on} onClick={() => setCompact(!on)} title={on ? "Show whole posts again" : "Headlines only, to look through a lot fast"} data-compact-toggle>
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 6h16M4 12h16M4 18h16" />
      </svg>
      {t("Compact")}
    </button>
  );
}
