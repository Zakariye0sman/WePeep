"use client";

// Telling one tap from two, and both from a hold or a swipe, on a picture or a video (the owner, 15 October 2026:
// "double-tap to like on clips and pictures"). Two taps close together in time and place: `onDoubleTap`. One tap, once
// it is clear no second is coming: `onTap`. A finger held down: `onHold`, then `onRelease` when it lifts (a video
// pauses while it is held). A finger that moves is scrolling or swiping, and is left alone: the browser has it.
import { useEffect, useRef, type PointerEvent } from "react";

/** How far a tap may move, in pixels, and how near the second tap of a double tap must be to the first. */
const TAP_MOVE = 12;
const DOUBLE_NEAR = 48;
/** How soon the second tap of a double tap comes, and how long a press lasts before it is a hold (milliseconds). */
export const DOUBLE_MS = 300;
const HOLD_MS = 250;

/** Where a tap was, in the tapped element's own pixels. */
export type Spot = { x: number; y: number };

type Down = { id: number; x: number; y: number; spot: Spot };

export function useTaps({ onTap, onDoubleTap, onHold, onRelease }: { onTap?: (spot: Spot) => void; onDoubleTap?: (spot: Spot) => void; onHold?: () => void; onRelease?: () => void }) {
  const state = useRef({ down: null as Down | null, last: null as { x: number; y: number; at: number } | null, single: undefined as ReturnType<typeof setTimeout> | undefined, hold: undefined as ReturnType<typeof setTimeout> | undefined, holding: false });
  // (the latest handlers, for the waits that call them later)
  const handlers = useRef({ onTap, onDoubleTap, onHold, onRelease });
  useEffect(() => {
    handlers.current = { onTap, onDoubleTap, onHold, onRelease };
  });
  useEffect(() => {
    const now = state.current;
    return () => {
      clearTimeout(now.single);
      clearTimeout(now.hold);
    };
  }, []);

  function letGo() {
    const now = state.current;
    clearTimeout(now.hold);
    now.down = null;
    if (now.holding) {
      now.holding = false;
      handlers.current.onRelease?.();
      return true;
    }
    return false;
  }

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      const now = state.current;
      const box = event.currentTarget.getBoundingClientRect();
      now.down = { id: event.pointerId, x: event.clientX, y: event.clientY, spot: { x: event.clientX - box.left, y: event.clientY - box.top } };
      clearTimeout(now.hold);
      if (handlers.current.onHold) {
        now.hold = setTimeout(() => {
          if (!now.down) return;
          now.holding = true;
          clearTimeout(now.single);   // (a hold is not the second tap of anything)
          now.last = null;
          handlers.current.onHold?.();
        }, HOLD_MS);
      }
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const down = state.current.down;
      if (!down || down.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > TAP_MOVE) letGo();
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const now = state.current;
      const down = now.down;
      if (!down || down.id !== event.pointerId) return;
      if (letGo()) return;   // a hold, let go of: not a tap
      const last = now.last;
      if (handlers.current.onDoubleTap && last && event.timeStamp - last.at <= DOUBLE_MS && Math.hypot(event.clientX - last.x, event.clientY - last.y) <= DOUBLE_NEAR) {
        clearTimeout(now.single);
        now.last = null;
        handlers.current.onDoubleTap(down.spot);
        return;
      }
      now.last = { x: event.clientX, y: event.clientY, at: event.timeStamp };
      clearTimeout(now.single);
      const spot = down.spot;
      // (with a double tap to tell it from, a single tap waits a moment to be sure it is one)
      now.single = setTimeout(() => handlers.current.onTap?.(spot), handlers.current.onDoubleTap ? DOUBLE_MS : 0);
    },
    onPointerCancel() {
      letGo();
    },
  };
}
