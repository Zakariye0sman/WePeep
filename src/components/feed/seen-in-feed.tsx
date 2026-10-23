"use client";

// Cards seen in a feed (half of one or more on the screen for a second): told to the site in batches, each card once a
// page, so that a post's author can see how many times it was seen (lib/posts/insights.ts). Only the numbers are kept, never
// who, and nothing is kept on the device.
import { useEffect, useRef } from "react";

const SEEN_MS = 1_000;
const SEND_EVERY_MS = 10_000;

export function SeenInFeed({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = box.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const told = new Set<string>();
    const waiting = new Set<string>();
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const send = () => {
      if (!waiting.size) return;
      const ids = [...waiting].slice(0, 50);
      ids.forEach((id) => waiting.delete(id));
      const body = JSON.stringify({ ids });
      // (a beacon still goes when the page is being left)
      if (!navigator.sendBeacon?.("/api/posts/seen", new Blob([body], { type: "application/json" }))) {
        void fetch("/api/posts/seen", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => undefined);
      }
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.seen;
          if (!id || told.has(id)) continue;
          if (entry.isIntersecting && !timers.has(id)) {
            timers.set(id, setTimeout(() => {
              timers.delete(id);
              told.add(id);
              waiting.add(id);
            }, SEEN_MS));
          } else if (!entry.isIntersecting) {
            clearTimeout(timers.get(id));
            timers.delete(id);
          }
        }
      },
      { threshold: 0.5 },
    );
    const watch = () => root.querySelectorAll<HTMLElement>("[data-seen]").forEach((card) => observer.observe(card));
    watch();
    // (cards added as more are loaded are watched too)
    const added = new MutationObserver(watch);
    added.observe(root, { childList: true, subtree: true });
    const every = setInterval(send, SEND_EVERY_MS);
    const hidden = () => {
      if (document.visibilityState === "hidden") send();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      send();
      clearInterval(every);
      observer.disconnect();
      added.disconnect();
      document.removeEventListener("visibilitychange", hidden);
      timers.forEach((timer) => clearTimeout(timer));
    };
  }, []);
  return <div ref={box}>{children}</div>;
}
