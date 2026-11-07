"use client";

// Reading mode on a long post (the owner's spec, 29 October 2026: "Reading mode for long-form articles, with adjustable
// fonts and no distractions"): the post alone, its words larger, in a narrower column, with the app's bars, the buttons
// under it, the context, the claims and the discussion put away (globals.css, html[data-reading]) until it is closed.
// The size chosen is kept on this device (READING_SIZE_KEY).
import { useT } from "@/components/shell/language";
import { useEffect, useState } from "react";

import { READING_SIZE_KEY } from "@/lib/site";

const SIZES = [1.0625, 1.1875, 1.3125, 1.5, 1.75] as const;
const USUAL = 1;

function keptSize(): number {
  try {
    const kept = Number(localStorage.getItem(READING_SIZE_KEY));
    return SIZES.some((_, at) => at === kept) ? kept : USUAL;
  } catch {
    return USUAL;
  }
}

export function ReadingMode() {
  const t = useT();
  const [on, setOn] = useState(false);
  const [size, setSize] = useState(USUAL);

  useEffect(() => {
    const page = document.documentElement;
    if (on) {
      page.dataset.reading = "1";
      page.style.setProperty("--reading-size", `${SIZES[size]}rem`);
      window.scrollTo({ top: 0 });
    } else {
      delete page.dataset.reading;
      page.style.removeProperty("--reading-size");
    }
    return () => {
      delete page.dataset.reading;
      page.style.removeProperty("--reading-size");
    };
  }, [on, size]);

  function resize(by: number) {
    const next = Math.min(SIZES.length - 1, Math.max(0, size + by));
    setSize(next);
    try {
      localStorage.setItem(READING_SIZE_KEY, String(next));
    } catch {
      /* this page only */
    }
  }

  if (!on) {
    return (
      <button type="button" className="button button-small button-quiet" onClick={() => { setSize(keptSize()); setOn(true); }} data-reading-open>
        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3zM21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z" />
        </svg>
        {t("Reading mode")}
      </button>
    );
  }
  return (
    <div className="fixed inset-x-0 bottom-4 z-[55] flex justify-center px-4 pb-[env(safe-area-inset-bottom)]" role="region" aria-label={t("Reading mode")} data-reading-bar>
      <div className="flex items-center gap-1 rounded-xl border border-rule bg-raised px-2 py-1.5 text-sm shadow-lg">
        <button type="button" className="rounded-lg px-3 py-1.5 font-semibold disabled:opacity-40" onClick={() => resize(-1)} disabled={size === 0} aria-label={t("Smaller words")}>A−</button>
        <button type="button" className="rounded-lg px-3 py-1.5 text-lg font-semibold disabled:opacity-40" onClick={() => resize(1)} disabled={size === SIZES.length - 1} aria-label={t("Larger words")}>A+</button>
        <span className="mx-1 h-5 w-px bg-rule" aria-hidden="true" />
        <button type="button" className="rounded-lg px-3 py-1.5 font-semibold" onClick={() => setOn(false)}>{t("Done")}</button>
      </div>
    </div>
  );
}
