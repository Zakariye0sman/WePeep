"use client";

// Home's two feeds a swipe apart, as TikTok's and X's are (the owner, 7 November 2026): a finger moved sideways across
// the feed goes to the feed beside it, Following on the left, Breaking on the right, and the new one comes in from that
// side (globals.css, .feed-enter); the tabs say which it is on. Not from a screen's edge (a step back, there, on a
// phone), nor over what moves sideways itself (pictures, a row of chips or of stories), nor in a field being written in.
// In the app only, where Following is.
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** How far sideways a finger goes (pixels), how far up or down it may wander, how near an edge it may not start, how quick. */
const ALONG = 70;
const ACROSS = 45;
const EDGE = 28;
const WITHIN_MS = 700;

/** Whether what the finger is on moves sideways itself, or takes words. */
function ownsSideways(from: Element | null): boolean {
  for (let at = from; at && at !== document.body; at = at.parentElement) {
    if (at.matches("input, textarea, select, video, dialog, [data-media], [data-no-swipe]")) return true;
    const style = getComputedStyle(at);
    if ((style.overflowX === "auto" || style.overflowX === "scroll") && at.scrollWidth > at.clientWidth + 1) return true;
  }
  return false;
}

export function FeedSwipe({ tabs, current, children }: { tabs: readonly string[]; current: string; children: React.ReactNode }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = box.current;
    const root = document.documentElement;
    if (!element || !root.dataset.app) return;
    let start: { x: number; y: number; at: number } | null = null;
    // (the side the next feed comes in from is said until the next touch)
    const touched = () => {
      delete root.dataset.feedFrom;
    };
    const down = (event: TouchEvent) => {
      const touch = event.touches[0];
      const clear = event.touches.length === 1 && touch.clientX > EDGE && touch.clientX < window.innerWidth - EDGE && !ownsSideways(event.target as Element);
      start = clear ? { x: touch.clientX, y: touch.clientY, at: Date.now() } : null;
    };
    const up = (event: TouchEvent) => {
      if (!start) return;
      const touch = event.changedTouches[0];
      const along = touch.clientX - start.x;
      const across = touch.clientY - start.y;
      const quick = Date.now() - start.at < WITHIN_MS;
      start = null;
      if (!quick || Math.abs(along) < ALONG || Math.abs(across) > ACROSS || Math.abs(along) < 2 * Math.abs(across)) return;
      const next = tabs[tabs.indexOf(current) + (along < 0 ? 1 : -1)];
      if (!next) return;
      root.dataset.feedFrom = along < 0 ? "right" : "left";
      router.push(`/?tab=${next}`);
    };
    window.addEventListener("pointerdown", touched, { capture: true, passive: true });
    element.addEventListener("touchstart", down, { passive: true });
    element.addEventListener("touchend", up, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", touched, { capture: true });
      element.removeEventListener("touchstart", down);
      element.removeEventListener("touchend", up);
    };
  }, [tabs, current, router]);
  return <div ref={box}>{children}</div>;
}
