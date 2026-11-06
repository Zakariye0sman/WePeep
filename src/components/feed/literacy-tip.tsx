"use client";

// A media literacy tip on Home (lib/site/literacy.ts): one a day, put away with a tap until the next.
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
    <aside className="card mb-4 flex items-start gap-3 p-3 text-sm" aria-label="A tip" data-literacy-tip>
      <p className="min-w-0 flex-1"><strong className="font-semibold">{title}</strong> {words}</p>
      <button
        type="button"
        className="link shrink-0"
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
