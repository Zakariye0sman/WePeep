"use client";

// Tapping a claim in the text goes to that claim further down the page; this opens its Breakdown when it gets there.
// Without JavaScript the link still goes to the claim, and the Breakdown opens with one more tap.
import { useEffect } from "react";

export function BreakdownOpener() {
  useEffect(() => {
    const open = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id.startsWith("claim-")) return;
      const panel = document.getElementById(id);
      // (a claim inside a reply sits in a folded list: unfold what contains it, then its own Breakdown)
      for (let parent = panel?.parentElement; parent; parent = parent.parentElement) {
        if (parent instanceof HTMLDetailsElement) parent.open = true;
      }
      const breakdown = panel?.querySelector<HTMLDetailsElement>("details[data-breakdown]");
      if (breakdown) breakdown.open = true;
      panel?.scrollIntoView({ block: "start" });
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  return null;
}
