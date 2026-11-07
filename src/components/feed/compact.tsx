"use client";

// The compact feed (the owner, 6 November 2026, as Reddit, Google News and Feedly offer it): each post its label, its
// headline, and where and when, for scanning a lot of news fast; a tap opens it whole. Chosen in Settings, "Content and
// feed" (since 7 November 2026, the owner: it is set once, and was a chip on Home, above the first post), kept on this
// device (COMPACT_KEY), put on the page before it is drawn (lib/site/index.ts TEXT_BOOT: data-compact on <html>).
// What a card leaves out then is marked on it (components/posts/post-card.tsx, data-card-more), on Home and Discover's
// list alone (data-compactable): a profile or a post's page is read whole.
import { useT } from "@/components/shell/language";
import { useSyncExternalStore } from "react";

import { COMPACT_KEY } from "@/lib/site";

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

/** The switch in Settings, "Content and feed": headlines only, or whole posts. */
export function CompactSetting() {
  const t = useT();
  const on = useSyncExternalStore(subscribe, compactOn, () => false);
  return (
    <label className="mt-3 flex items-center justify-between gap-3" data-compact-setting>
      <span>
        {t("Compact feed")}
        <span className="block text-sm text-ink-soft">{t("Each post as its label, headline, and where and when, to look through a lot fast. Kept on this device.")}</span>
      </span>
      <input type="checkbox" className="h-5 w-5 shrink-0 accent-[var(--brand)]" checked={on} onChange={(event) => setCompact(event.target.checked)} />
    </label>
  );
}
