"use client";

// The heart that bursts where a picture or a video was tapped twice: it jumps up, settles, floats away and fades
// (globals.css, "heart-burst"). White with a shadow, so that it reads on any picture; never in the colours that say
// something about evidence. A device that asks for less motion is shown none (the like still happens).
import { useCallback, useState } from "react";

import { buzz } from "@/components/haptics";
import type { Spot } from "@/components/taps";

type Burst = Spot & { key: number; tilt: number };

let made = 0;

/** The hearts on the screen, one more for each double tap, each gone once it has floated away. */
export function useBursts() {
  const [bursts, setBursts] = useState<Burst[]>([]);
  const burst = useCallback((spot: Spot) => {
    buzz("tap");
    made += 1;
    setBursts((now) => [...now, { ...spot, key: made, tilt: Math.round(Math.random() * 30 - 15) }]);
  }, []);
  const gone = useCallback((key: number) => setBursts((now) => now.filter((one) => one.key !== key)), []);
  return { bursts, burst, gone };
}

/** Drawn over the picture or the video (inside an element that is `relative`). */
export function HeartBursts({ bursts, onGone }: { bursts: Burst[]; onGone: (key: number) => void }) {
  if (bursts.length === 0) return null;
  return (
    <span className="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-hidden="true">
      {bursts.map((one) => (
        <svg
          key={one.key}
          viewBox="0 0 24 24"
          className="heart-burst absolute h-24 w-24 text-white"
          style={{ left: one.x - 48, top: one.y - 48, "--tilt": `${one.tilt}deg` } as React.CSSProperties}
          fill="currentColor"
          onAnimationEnd={() => onGone(one.key)}
        >
          <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
        </svg>
      ))}
    </span>
  );
}

/**
 * Likes a post (never takes a like back: a second double tap leaves it liked). Answers how many like it now; "sign in"
 * for someone who is not signed in (to be taken there: `signInFor`); or null when it could not.
 */
export async function likeOnce(postId: string): Promise<number | "sign in" | null> {
  try {
    const answer = await fetch(`/api/posts/${encodeURIComponent(postId)}/like`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ liked: true }) });
    if (answer.status === 401) return "sign in";
    if (!answer.ok) return null;
    return ((await answer.json()) as { likes: number }).likes;
  } catch {
    return null;
  }
}

/** Where someone is sent to sign in, to come back to the page they are on. */
export function signInFor(): string {
  return `/signin?callbackUrl=${encodeURIComponent(window.location.pathname + window.location.search)}`;
}

/** Whether this page is the installed app: on the website (for looking around) a double tap likes nothing. */
export function inTheApp(): boolean {
  return document.documentElement.dataset.app === "1";
}
