"use client";

// Movement in answer to a touch (the owner, 14 October 2026: "interactions should have a animation aspect to it"): a
// button that switches something on or off (a like, a repost, a follow, the sound: whatever carries aria-pressed) pops
// as it is pressed, every time. The movement itself is CSS (globals.css, "Movement in answer to a touch"); this only
// marks the button for it, on every page, from one listener. In the app it is felt in the hand too (components/shell/haptics.ts).
import { useEffect } from "react";

import { buzz } from "@/components/shell/haptics";

export function Interactions() {
  useEffect(() => {
    const pressed = (event: MouseEvent) => {
      const button = (event.target as Element | null)?.closest?.("button[aria-pressed]:not([data-shutter])");
      if (!(button instanceof HTMLButtonElement) || button.disabled) return;
      buzz("tap");
      button.removeAttribute("data-pop");
      void button.offsetWidth;   // (so that a second press pops it again, not only the first)
      button.setAttribute("data-pop", "");
      const done = (end: AnimationEvent) => {
        if (end.target !== button) return;
        button.removeAttribute("data-pop");
        button.removeEventListener("animationend", done);
      };
      button.addEventListener("animationend", done);
    };
    document.addEventListener("click", pressed);
    return () => document.removeEventListener("click", pressed);
  }, []);
  return null;
}
