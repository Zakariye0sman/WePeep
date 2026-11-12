"use client";

// Refreshing the screen (the owner, 15 October 2026: "There's no pull-down to refresh ... and tapping the current tab
// doesn't jump back to the top"). Pulled down from its top, a screen of the app is read again; so is one whose tab is
// tapped while it is already at its top (components/shell/app-shell.tsx). One signal does it, REFRESH, heard here (the page
// is drawn again) and by the screens that hold lists of their own (the clips, the news), which fetch theirs.
//
// The app only: a browser has its own pulling down. Never from inside a map (a finger there moves the map), the
// camera, a window open over the page, or something being written in.
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { Peeper } from "@/components/peeper/peeper";
import { buzz } from "@/components/shell/haptics";
import { toast } from "@/components/shell/toasts";
import { seriousScreen } from "@/lib/peeper";

/** Read again what is on the screen. */
export const REFRESH = "wepeop:refresh";

/** How far it is pulled before letting go refreshes, and the most it moves (pixels, after the give). */
const READY = 64;
const FURTHEST = 96;
const NOT_FROM = "[data-no-pull], [data-capture], dialog, input, textarea, select, [contenteditable]";

/** Whether a finger put down on `target` is at the very top of all that scrolls around it. */
function atTop(target: EventTarget | null): boolean {
  if (window.scrollY > 0 || !(target instanceof Element) || target.closest(NOT_FROM)) return false;
  for (let element: Element | null = target; element; element = element.parentElement) {
    if (element.scrollTop > 0) return false;
  }
  return true;
}

export function PullToRefresh() {
  const router = useRouter();
  const [pull, setPull] = useState(0);
  const [turning, setTurning] = useState(false);
  const [drawing, startDrawing] = useTransition();

  // the signal: the page is drawn again (the arrows turn meanwhile)
  useEffect(() => {
    let done: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      // (with no connection the screen cannot be read again: what is on it stays, and the person is told so)
      if (navigator.onLine === false) {
        toast({ text: "Couldn't refresh. Showing saved posts." });
        return;
      }
      setTurning(true);
      startDrawing(() => router.refresh());
      clearTimeout(done);
      done = setTimeout(() => setTurning(false), 700);
    };
    window.addEventListener(REFRESH, refresh);
    return () => {
      window.removeEventListener(REFRESH, refresh);
      clearTimeout(done);
    };
  }, [router]);

  // the finger
  useEffect(() => {
    if (document.documentElement.dataset.app !== "1") return;
    let from: { x: number; y: number } | null = null;
    let pulled = 0;
    const down = (event: TouchEvent) => {
      from = event.touches.length === 1 && atTop(event.target) ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
      pulled = 0;
    };
    const moved = (event: TouchEvent) => {
      if (!from || event.touches.length !== 1) return;
      const by = { x: event.touches[0].clientX - from.x, y: event.touches[0].clientY - from.y };
      const was = pulled;
      pulled = by.y > 0 && by.y > Math.abs(by.x) && window.scrollY <= 0 ? Math.min(FURTHEST, by.y * 0.45) : 0;
      if (was < READY && pulled >= READY) buzz("tap");   // (far enough: letting go now reads the screen again)
      setPull(pulled);
    };
    const up = () => {
      if (from && pulled >= READY) window.dispatchEvent(new Event(REFRESH));
      from = null;
      pulled = 0;
      setPull(0);
    };
    window.addEventListener("touchstart", down, { passive: true });
    window.addEventListener("touchmove", moved, { passive: true });
    window.addEventListener("touchend", up);
    window.addEventListener("touchcancel", up);
    return () => {
      window.removeEventListener("touchstart", down);
      window.removeEventListener("touchmove", moved);
      window.removeEventListener("touchend", up);
      window.removeEventListener("touchcancel", up);
    };
  }, []);

  const busy = turning || drawing;
  if (!pull && !busy) return null;
  // (Peeper, the owner's "signature interaction" of 12 November 2026: it peeks up from behind its bar as the screen is
  // pulled, and looks about while it is read again. Never on a serious screen: lib/peeper.ts)
  if (!seriousScreen()) {
    return (
      <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+3.5rem)] z-40 flex justify-center" aria-hidden="true">
        <span className="flex items-center justify-center rounded-full border border-rule bg-raised px-3 py-2 shadow-md" style={{ transform: `translateY(${busy ? 16 : pull - 32}px)`, opacity: busy ? 1 : Math.min(1, pull / READY) }}>
          {/* (surprised once it is pulled far enough to read the screen again: the owner's table) */}
          <Peeper size={56} mood={!busy && pull >= READY ? "surprised" : "curious"} peek={busy ? 1 : Math.min(1, pull / READY)} look={busy} blink={false} />
        </span>
      </div>
    );
  }
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+3.5rem)] z-40 flex justify-center" aria-hidden="true">
      <span
        className="flex h-10 w-10 items-center justify-center rounded-full border border-rule bg-raised text-brand-ink shadow-md"
        style={{ transform: `translateY(${busy ? 16 : pull - 32}px)`, opacity: busy ? 1 : Math.min(1, pull / READY) }}
      >
        <svg viewBox="0 0 24 24" className={`h-5 w-5 ${busy ? "animate-spin" : ""}`} style={busy ? undefined : { transform: `rotate(${pull * 4}deg)` }} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 12a8 8 0 1 1-2.3-5.7" />
          <path d="M20 4v4h-4" />
        </svg>
      </span>
    </div>
  );
}
