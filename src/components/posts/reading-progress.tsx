"use client";

// How far through a long report the reader is (the owner, 6 November 2026, as Medium and the news apps show it): a thin
// line in the logo's green along the top of the screen, filling as the report's own words go by ([data-reading-body]),
// not the replies under them. Only on a long report (app/post/[id]/page.tsx, LONG_READ_FROM). For a screen reader it is
// nothing: the words themselves say where one is.
import { useEffect, useState } from "react";

export function ReadingProgress() {
  const [read, setRead] = useState(0);
  useEffect(() => {
    const body = document.querySelector<HTMLElement>("[data-reading-body]");
    if (!body) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const box = body.getBoundingClientRect();
      // (none while its first line is still below the screen; all once its last line has come up into view)
      setRead(box.height > 0 ? Math.min(1, Math.max(0, (window.innerHeight - box.top) / box.height)) : 0);
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    soon();
    window.addEventListener("scroll", soon, { passive: true });
    window.addEventListener("resize", soon);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", soon);
      window.removeEventListener("resize", soon);
    };
  }, []);
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 z-50 h-[3px]" style={{ top: "env(safe-area-inset-top)" }} data-reading-progress>
      <div className="h-full origin-left bg-brand" style={{ transform: `scaleX(${read})` }} />
    </div>
  );
}
