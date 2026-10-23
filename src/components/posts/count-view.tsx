"use client";

// A post opened: once its page has been on the screen two seconds, its count goes up by one (lib/clips/index.ts, countView),
// for its author's Insights. Once a page; nothing for a page left at once, or one fetched ahead and never looked at.
import { useEffect } from "react";

export function CountView({ postId }: { postId: string }) {
  useEffect(() => {
    const timer = setTimeout(() => {
      if (document.visibilityState === "visible") void fetch(`/api/posts/${postId}/view`, { method: "POST" }).catch(() => undefined);
    }, 2_000);
    return () => clearTimeout(timer);
  }, [postId]);
  return null;
}
