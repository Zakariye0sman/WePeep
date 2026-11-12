"use client";

// Peeper, WePeep's character (the owner, 12 November 2026: "our app icon as well as our character, similar to Snoo for
// Reddit or the owl for Duolingo"): green eyes peeking over a rounded green bar, drawn here once, from the owner's own
// drawing (assets/peeper.svg is the same, for the app's icons: scripts/make-icons.ts).
//
// A guide, not a reporter: Peeper is for the friendly, in-between moments (loading, an empty screen, joining, a
// celebration, a break). Never on breaking news, an emergency, a tragedy or graphic content, and never on or near a
// post's label or how well supported it is, so that neither ever looks like a joke or a mascot's opinion
// (docs/features/peeper.md). A screen that is serious says so with `data-serious` (lib/peeper.ts), and what shows Peeper
// on any screen (the pull to refresh) looks for it.
//
// Only the eyes change with its mood:
//   curious   looking up and to the side (the drawing as it is)       splash, loading, empty screens
//   happy     closed, curved upward ^ ^                               celebrations, all caught up
//   sleepy    half-closed lids                                        offline, quiet hours
//   surprised bigger pupils, in the middle                            something new nearby
//   confused  pupils looking different ways                           errors, nothing found
//   gentle    soft, lowered                                           a break, Calm mode
// It blinks every few seconds, peeks up from behind the bar, and looks from side to side while something loads; with
// "reduce motion" it is still. Five quick taps on a playful one and it winks.
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

export type PeeperMood = "curious" | "happy" | "sleepy" | "surprised" | "confused" | "gentle";

/** The drawing's own box: two eyes over a bar, wider than tall. */
export const PEEPER_WIDTH = 218;
export const PEEPER_HEIGHT = 86;

/** Each eye's middle, how far its pupil looks (from the middle), how large the pupil is, and how low its lid comes. */
const EYES = [69, 147] as const;
const EYE_Y = 40;
const RING = 33;
const INSIDE = 26.5;
type Look = { dx: number; dy: number; pupil: number; lid: number };
const LOOKS: Record<Exclude<PeeperMood, "happy">, [Look, Look]> = {
  curious: [{ dx: 13, dy: -9, pupil: 16, lid: 0 }, { dx: 13, dy: -9, pupil: 16, lid: 0 }],
  sleepy: [{ dx: 4, dy: -2, pupil: 14, lid: 28 }, { dx: 4, dy: -2, pupil: 14, lid: 28 }],
  surprised: [{ dx: 0, dy: -9, pupil: 19, lid: 0 }, { dx: 0, dy: -9, pupil: 19, lid: 0 }],
  confused: [{ dx: -13, dy: -9, pupil: 15, lid: 0 }, { dx: 14, dy: -3, pupil: 15, lid: 0 }],
  gentle: [{ dx: 2, dy: -4, pupil: 14, lid: 20 }, { dx: 2, dy: -4, pupil: 14, lid: 20 }],
};

const watchMotion = (changed: () => void) => {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
const lessMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A number from 0 to 9 from an id, the same on the server and in the browser: each Peeper blinks in its own time. */
const spread = (id: string) => [...id].reduce((sum, character) => sum + character.charCodeAt(0), 0) % 10;

/**
 * Peeper. `size`: its width in pixels (its height follows). `blink`: now and then. `peek`: rises from behind the bar as it
 * appears; or, as a number from 0 to 1, how far it has risen (the pull to refresh). `look`: from side to side (while
 * something loads). `follow`: its eyes follow a finger or the pointer. `playful`: five quick taps and it winks. `label`:
 * what it is said to be, for a screen reader; with none it is only a picture beside words that say it all.
 */
export function Peeper({ mood = "curious", size = 96, blink = true, peek = false, look = false, follow = false, playful = false, label, className = "" }: { mood?: PeeperMood; size?: number; blink?: boolean; peek?: boolean | number; look?: boolean; follow?: boolean; playful?: boolean; label?: string; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const box = useRef<SVGSVGElement>(null);
  const reduced = useSyncExternalStore(watchMotion, lessMotion, () => false);
  const [winking, setWinking] = useState(false);
  const taps = useRef<number[]>([]);
  const [towards, setTowards] = useState<{ dx: number; dy: number } | null>(null);

  // (eyes that follow: towards the pointer, as far as the eye allows)
  useEffect(() => {
    if (!follow || reduced) return;
    const move = (event: PointerEvent) => {
      const at = box.current?.getBoundingClientRect();
      if (!at) return;
      const x = event.clientX - (at.left + at.width / 2);
      const y = event.clientY - (at.top + at.height * (EYE_Y / PEEPER_HEIGHT));
      const length = Math.hypot(x, y) || 1;
      const reach = Math.min(1, length / 160);
      // (never down behind the bar: the eyes look up and to the sides)
      setTowards({ dx: (x / length) * 14 * reach, dy: Math.min(-2, (y / length) * 10 * reach) });
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [follow, reduced]);

  useEffect(() => {
    if (!winking) return;
    const done = window.setTimeout(() => setWinking(false), 1200);
    return () => window.clearTimeout(done);
  }, [winking]);

  const tap = () => {
    if (!playful) return;
    const now = performance.now();
    taps.current = [...taps.current.filter((at) => now - at < 2000), now];
    if (taps.current.length >= 5) {
      taps.current = [];
      setWinking(true);
    }
  };

  const height = Math.round((size * PEEPER_HEIGHT) / PEEPER_WIDTH);
  const risen = typeof peek === "number" ? Math.min(1, Math.max(0, peek)) : null;
  const motion = reduced ? "" : `${blink ? " peeper-blink" : ""}${peek === true ? " peeper-peek" : ""}${look ? " peeper-look" : ""}`;
  const timing = { "--peeper-blink-every": `${4 + spread(id) / 5}s`, "--peeper-blink-delay": `${spread(id) / 4}s` } as React.CSSProperties;

  const eye = (side: 0 | 1) => {
    const x = EYES[side];
    const closed = mood === "happy" || (winking && side === 0);
    if (closed) return <path key={side} d={`M ${x - 29} ${EYE_Y + 6} Q ${x} ${EYE_Y - 36} ${x + 29} ${EYE_Y + 6}`} fill="none" stroke="currentColor" strokeWidth="13" strokeLinecap="round" />;
    const shape = LOOKS[mood][side];
    const dx = towards?.dx ?? shape.dx;
    const dy = towards?.dy ?? shape.dy;
    return (
      <g key={side}>
        <circle cx={x} cy={EYE_Y} r={RING} fill="none" stroke="currentColor" strokeWidth="13" />
        <g clipPath={`url(#${id}-${side})`}>
          <g className="peeper-pupil">
            <circle cx={x + dx} cy={EYE_Y + dy} r={shape.pupil} fill="currentColor" />
            <circle cx={x + dx + 2} cy={EYE_Y + dy - shape.pupil * 0.4} r="3.2" className="peeper-shine" />
          </g>
          {shape.lid ? <rect x={x - INSIDE} y={EYE_Y - INSIDE} width={INSIDE * 2} height={shape.lid - (EYE_Y - INSIDE)} fill="currentColor" /> : null}
          {/* (the lid that comes down when it blinks) */}
          <rect className="peeper-lid" x={x - INSIDE} y={EYE_Y - INSIDE - 34} width={INSIDE * 2} height="34" fill="currentColor" />
        </g>
      </g>
    );
  };

  return (
    <svg
      ref={box}
      viewBox={`0 0 ${PEEPER_WIDTH} ${PEEPER_HEIGHT}`}
      width={size}
      height={height}
      className={`peeper${motion} ${className}`}
      style={timing}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      onClick={playful ? tap : undefined}
      data-peeper={winking ? "wink" : mood}
    >
      <defs>
        {EYES.map((x, side) => (
          <clipPath key={side} id={`${id}-${side}`}>
            {/* (a little under the ring, so no seam shows where the pupil meets it) */}
            <circle cx={x} cy={EYE_Y} r={INSIDE + 1} />
          </clipPath>
        ))}
      </defs>
      <g className="peeper-eyes" style={risen === null ? undefined : { transform: `translateY(${Math.round((1 - risen) * 46)}px)` }}>
        {eye(0)}
        {eye(1)}
      </g>
      <rect className="peeper-bar" x="0" y="42" width={PEEPER_WIDTH} height="44" rx="22" fill="currentColor" />
    </svg>
  );
}
