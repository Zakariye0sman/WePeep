"use client";

// A media literacy tip among Home's posts, after the second (lib/site/literacy.ts; there since 7 November 2026, the
// owner: it was above the feed): one a day, put away with a tap until the next. Nothing until it has looked whether it
// was put away today, so its place in the feed stays empty (and hidden) until then.
import { useEffect, useState } from "react";

import { TIP_KEY } from "@/lib/site";
import { useT } from "@/components/shell/language";

export function LiteracyTip({ title, words }: { title: string; words: string }) {
  const t = useT();
  const [shown, setShown] = useState(false);
  const today = new Date().toDateString();
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- kept on this device: read once after mounting
      setShown(localStorage.getItem(TIP_KEY) !== today);
    } catch {
      setShown(true);
    }
  }, [today]);
  if (!shown) return null;
  return (
    <aside className="card flex items-start gap-3 p-3 text-sm" aria-label="A tip" data-literacy-tip>
      <p className="min-w-0 flex-1"><strong className="font-semibold">{title}</strong> {words}</p>
      <button
        type="button"
        className="button button-small button-quiet shrink-0"
        onClick={() => {
          setShown(false);
          try {
            localStorage.setItem(TIP_KEY, today);
          } catch {
            /* this page only */
          }
        }}
      >
        {t("Put away")}
      </button>
    </aside>
  );
}
