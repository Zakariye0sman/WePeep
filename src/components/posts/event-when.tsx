"use client";

// When an event is, in the reader's own time and words (lib/posts/event-rules.ts, `whenWords`): worked out in the browser,
// where the reader's clock and language are known.
import { useEffect, useState } from "react";

import { whenWords } from "@/lib/posts/event-rules";

export function EventWhen({ startsAt, endsAt, className = "" }: { startsAt: Date | string; endsAt: Date | string | null; className?: string }) {
  const [when, setWhen] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the reader's own clock and language are known only in the browser
    setWhen(whenWords(startsAt, endsAt));
  }, [startsAt, endsAt]);
  return <time dateTime={new Date(startsAt).toISOString()} className={className}>{when || " "}</time>;
}
