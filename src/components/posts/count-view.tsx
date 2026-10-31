"use client";

// A post opened: once its page has been on the screen two seconds, its count goes up by one (lib/clips/index.ts, countView),
// for its author's Insights. Once a page; nothing for a page left at once, or one fetched ahead and never looked at.
// This phone notes it watched it too, for itself alone (components/posts/watched.tsx).
import { useEffect } from "react";

import { noteWatched } from "@/components/posts/watched";

export function CountView({ postId, title }: { postId: string; title?: string }) {
  useEffect(() => {
    const timer = setTimeout(() => {
      if (document.visibilityState !== "visible") return;
      noteWatched(postId, title);
      void fetch(`/api/posts/${postId}/view`, { method: "POST" }).catch(() => undefined);
    }, 2_000);
    return () => clearTimeout(timer);
  }, [postId, title]);
  return null;
}
