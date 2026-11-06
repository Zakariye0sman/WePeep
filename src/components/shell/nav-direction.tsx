"use client";

// Which way the screens slide (app/template.tsx): back after a step back in the history (the phone's own back, a swipe
// from the edge, the back arrow: components/shell/back-button.tsx marks it too), until the next touch or key; forward
// otherwise. Said as html[data-nav-back], which turns the slide round (globals.css).
import { useEffect } from "react";

export function NavDirection() {
  useEffect(() => {
    const root = document.documentElement;
    const back = () => {
      root.dataset.navBack = "1";
    };
    const forward = () => {
      delete root.dataset.navBack;
    };
    window.addEventListener("popstate", back);
    window.addEventListener("pointerdown", forward, { capture: true, passive: true });
    window.addEventListener("keydown", forward, { capture: true });
    return () => {
      window.removeEventListener("popstate", back);
      window.removeEventListener("pointerdown", forward, { capture: true });
      window.removeEventListener("keydown", forward, { capture: true });
    };
  }, []);
  return null;
}
