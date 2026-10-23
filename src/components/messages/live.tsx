"use client";

// What a conversation needs from the browser: to stay at the newest message. (New messages arrive by themselves: the
// page is told the moment one is sent, components/shell/live-updates.tsx.)
import { useEffect, useRef } from "react";

/** Keeps the newest message in view: when the page opens, and whenever another message arrives. */
export function StayAtNewest({ count }: { count: number }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [count]);
  return <div ref={end} aria-hidden="true" />;
}
