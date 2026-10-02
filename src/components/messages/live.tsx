"use client";

// Two small things a conversation needs from the browser: to look for new messages now and then, and to stay at the
// newest message.
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Asks the server for the page again every few seconds, while the tab is the one being looked at. */
export function AutoRefresh({ seconds = 8 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}

/** Keeps the newest message in view: when the page opens, and whenever another message arrives. */
export function StayAtNewest({ count }: { count: number }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [count]);
  return <div ref={end} aria-hidden="true" />;
}
