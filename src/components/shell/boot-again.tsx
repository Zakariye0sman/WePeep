"use client";

// What runs before a page is drawn (app/layout.tsx: the app lock, the chosen look and text size, whether this is the
// installed app), run again once React has drawn it. For a page that calls notFound() or fails, Next.js sends a bare
// page of its own without that script, and draws the real page in the browser, where a script drawn by React never
// runs and whatever was on <html> is cleared. Without this, a dead link opened the website inside the app, and left the
// app lock off for as long as the app stayed open: nothing else locks a page, and moving between screens loads none.
//
// On every page, not only those, because a lock must not depend on noticing which page this is: the script can run twice.
import { useLayoutEffect } from "react";

/** First in <body>: before the page is painted, and before anything reads what the script sets. */
export function BootAgain({ script, nonce }: { script: string; nonce?: string }) {
  useLayoutEffect(() => {
    // (made here, not drawn by React: a script added like this does run, at once)
    const again = document.createElement("script");
    if (nonce) again.nonce = nonce;   // (the page's own mark: src/proxy.ts)
    again.textContent = script;
    document.head.append(again);
    again.remove();
  }, [script, nonce]);
  return null;
}
