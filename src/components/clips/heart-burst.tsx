"use client";

// Hearts. The one that bursts where a picture or a video was tapped twice: it jumps up, settles, floats away and fades
// (globals.css, "heart-burst"). And the like button's own heart (LikeHeart), in the clips.
//
// Their colour (the owner, 22 October 2026: "white hearts at the start", then "red", and "pink hearts over time
// gradually"; and, as they put it, "a normal like should remain a single tap ... avoid making users repeatedly tap
// just to change the heart's appearance"): a heart not yet liked is white; one tap likes, and it is red. As someone
// keeps liking through a visit, every few likes the red takes on a little more pink (likeLevel: 0 to 3), and each like
// lets a few small pink hearts float up from the button. Nothing changes by tapping the same heart again (that takes
// the like back). Never in the colours that say something about evidence. A device that asks for less motion is shown
// no movement (the like still happens).
import { useCallback, useId, useState, useSyncExternalStore } from "react";

import { buzz } from "@/components/shell/haptics";
import type { Spot } from "@/components/media/taps";

type Burst = Spot & { key: number; tilt: number; level: number };

let made = 0;

// ---------------------------------------------------------------- liking through a visit

/** How many likes were given in this visit (the browser tab's session), and the event that says it changed. */
const LIKES_KEY = "prosophic.likes-this-visit";
const LIKED = "prosophic:liked";
/** Every this many likes in a visit, the hearts take on a little more pink, up to the last level. */
const LIKES_A_LEVEL = 3;
export const LEVELS = 3;

function likesThisVisit(): number {
  try {
    return Number(sessionStorage.getItem(LIKES_KEY)) || 0;
  } catch {
    return 0;
  }
}

/** A like given (not one taken back): one more for this visit. */
export function noteLike(): void {
  try {
    sessionStorage.setItem(LIKES_KEY, String(likesThisVisit() + 1));
  } catch {
    /* private mode: the hearts simply stay red */
  }
  window.dispatchEvent(new Event(LIKED));
}

/** How pink the hearts are now: 0 (red) for the first few likes of a visit, up to LEVELS. */
export function likeLevel(likes: number): number {
  return Math.min(LEVELS, Math.floor(Math.max(0, likes - 1) / LIKES_A_LEVEL));
}

function watchLikes(changed: () => void) {
  window.addEventListener(LIKED, changed);
  return () => window.removeEventListener(LIKED, changed);
}

/** The pink of the hearts now, as it changes (0 on the server, and until the page has read the visit's likes). */
export function useLikeLevel(): number {
  return useSyncExternalStore(watchLikes, () => likeLevel(likesThisVisit()), () => 0);
}

/** The two colours of a liked heart at each level: red into a little more pink each time. */
const COLOURS: readonly [string, string][] = [
  ["#ff2d55", "#ff2d55"],
  ["#ff2d55", "#ff5f8f"],
  ["#ff3060", "#ff82ab"],
  ["#ff3a6b", "#ffa3c4"],
];

const HEART = "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z";

/** A heart filled red to pink (the level), its gradient its own. */
function FilledHeart({ level, className, style, onAnimationEnd }: { level: number; className?: string; style?: React.CSSProperties; onAnimationEnd?: () => void }) {
  const id = useId();
  const [from, to] = COLOURS[Math.min(Math.max(level, 0), LEVELS)];
  return (
    <svg viewBox="0 0 24 24" className={className} style={style} onAnimationEnd={onAnimationEnd} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={from} />
          <stop offset="100%" stopColor={to} />
        </linearGradient>
      </defs>
      <path d={HEART} fill={`url(#${id})`} />
    </svg>
  );
}

/**
 * The like button's heart in the clips: white and empty until liked, then filled red to pink (the visit's level). A
 * like just given pops, and a few small hearts float up from it (`fresh`: a number that changes with each like given).
 */
export function LikeHeart({ liked, fresh }: { liked: boolean; fresh: number }) {
  const level = useLikeLevel();
  if (!liked) {
    return (
      <svg viewBox="0 0 24 24" className="h-8 w-8" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d={HEART} />
      </svg>
    );
  }
  return (
    <span key={fresh} className="relative inline-flex">
      <FilledHeart level={level} className={`h-8 w-8 ${fresh ? "heart-pop" : ""}`} />
      {fresh
        ? [0, 1, 2].map((one) => (
            <FilledHeart key={one} level={Math.min(LEVELS, level + 1)} className="heart-float absolute left-1/2 top-0 h-3.5 w-3.5" style={{ "--drift": `${(one - 1) * 14}px`, animationDelay: `${one * 70}ms` } as React.CSSProperties} />
          ))
        : null}
    </span>
  );
}

/** The hearts on the screen, one more for each double tap, each gone once it has floated away. */
export function useBursts() {
  const [bursts, setBursts] = useState<Burst[]>([]);
  const burst = useCallback((spot: Spot) => {
    buzz("tap");
    made += 1;
    setBursts((now) => [...now, { ...spot, key: made, tilt: Math.round(Math.random() * 30 - 15), level: likeLevel(likesThisVisit()) }]);
  }, []);
  const gone = useCallback((key: number) => setBursts((now) => now.filter((one) => one.key !== key)), []);
  return { bursts, burst, gone };
}

/**
 * Drawn over the picture or the video (inside an element that is `relative`). `colour`: the clips' red to pink; without
 * it (a card in a feed), white with a shadow, as the like there is shown in the card's own colours.
 */
export function HeartBursts({ bursts, onGone, colour = false }: { bursts: Burst[]; onGone: (key: number) => void; colour?: boolean }) {
  if (bursts.length === 0) return null;
  return (
    <span className="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-hidden="true">
      {bursts.map((one) =>
        colour ? (
          <FilledHeart key={one.key} level={one.level} className="heart-burst absolute h-24 w-24" style={{ left: one.x - 48, top: one.y - 48, "--tilt": `${one.tilt}deg` } as React.CSSProperties} onAnimationEnd={() => onGone(one.key)} />
        ) : (
          <svg
            key={one.key}
            viewBox="0 0 24 24"
            className="heart-burst absolute h-24 w-24 text-white"
            style={{ left: one.x - 48, top: one.y - 48, "--tilt": `${one.tilt}deg` } as React.CSSProperties}
            fill="currentColor"
            onAnimationEnd={() => onGone(one.key)}
          >
            <path d={HEART} />
          </svg>
        ),
      )}
    </span>
  );
}

/**
 * Likes a post (never takes a like back: a second double tap leaves it liked). Answers how many like it now; "sign in"
 * for someone who is not signed in (to be taken there: `signInFor`); or null when it could not.
 */
export const POST_LIKED = "prosophic:post-liked";

export async function likeOnce(postId: string): Promise<number | "sign in" | null> {
  try {
    const answer = await fetch(`/api/posts/${encodeURIComponent(postId)}/like`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ liked: true }) });
    if (answer.status === 401) return "sign in";
    if (!answer.ok) return null;
    const { likes } = (await answer.json()) as { likes: number };
    // (the heart under the post fills in too: components/posts/like-button.tsx)
    window.dispatchEvent(new CustomEvent(POST_LIKED, { detail: { postId, likes } }));
    return likes;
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
