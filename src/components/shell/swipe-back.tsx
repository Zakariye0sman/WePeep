"use client";

// Back with a swipe from the left edge, on an iPhone (the owner, 15 October 2026: "swipe gestures (swipe back...)"). An
// app added to an iPhone's home screen has no back gesture of its own, though Safari and the phone's own apps do. A
// finger put down at the very left edge and moved to the right far enough goes back, as the back arrow does
// (components/shell/back-button.tsx); an arrow comes in with it, lit and felt once letting go will go back. An Android phone
// has its own back gesture, which already does this: nothing here there. Not on the app's main screens (there is
// nothing to go back to), nor from a map, the camera, an open window or something being written in.
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { goBack } from "@/components/shell/back-button";
import { buzz } from "@/components/shell/haptics";
import { isAppRoot } from "@/lib/site/app";

/** How near the left edge the finger must start, and how far to the right it must go (pixels). */
const EDGE = 24;
const GO = 72;
// (nor from a picture or a video, which a swipe moves between)
const NOT_FROM = "[data-no-pull], [data-capture], [data-no-swipe], [data-media], video, dialog, input, textarea, select, [contenteditable], .leaflet-container";

function onAnIPhone(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function SwipeBack() {
  const path = usePathname();
  const router = useRouter();
  const [pull, setPull] = useState(0);

  useEffect(() => {
    if (document.documentElement.dataset.app !== "1" || !onAnIPhone() || isAppRoot(path)) return;
    let from: { x: number; y: number } | null = null;
    let by = 0;
    const reset = () => {
      from = null;
      by = 0;
      setPull(0);
    };
    const down = (event: TouchEvent) => {
      const finger = event.touches[0];
      const target = event.target instanceof Element ? event.target : null;
      from = event.touches.length === 1 && finger.clientX <= EDGE && !target?.closest(NOT_FROM) ? { x: finger.clientX, y: finger.clientY } : null;
      by = 0;
    };
    const moved = (event: TouchEvent) => {
      if (!from || event.touches.length !== 1) return;
      const finger = event.touches[0];
      const across = finger.clientX - from.x;
      const down = finger.clientY - from.y;
      if (Math.abs(down) > 16 && Math.abs(down) > across) return reset();   // (scrolling, not going back)
      const was = by;
      by = Math.max(0, across);
      if (was < GO && by >= GO) buzz("tap");
      setPull(by);
    };
    const up = () => {
      const going = from !== null && by >= GO;
      reset();
      if (going) goBack(router, path);
    };
    window.addEventListener("touchstart", down, { passive: true });
    window.addEventListener("touchmove", moved, { passive: true });
    window.addEventListener("touchend", up);
    window.addEventListener("touchcancel", reset);
    return () => {
      window.removeEventListener("touchstart", down);
      window.removeEventListener("touchmove", moved);
      window.removeEventListener("touchend", up);
      window.removeEventListener("touchcancel", reset);
    };
  }, [path, router]);

  if (!pull) return null;
  const ready = pull >= GO;
  return (
    <div className="pointer-events-none fixed left-0 top-1/2 z-[55] -translate-y-1/2" aria-hidden="true">
      <span
        className={`flex h-11 w-11 items-center justify-center rounded-full border border-rule shadow-md ${ready ? "bg-brand text-on-brand" : "bg-raised text-ink"}`}
        style={{ transform: `translateX(${Math.min(pull, GO + 24) * 0.6 - 34}px)`, opacity: Math.min(1, pull / GO) }}
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 12H5" />
          <path d="M11 6l-6 6 6 6" />
        </svg>
      </span>
    </div>
  );
}
