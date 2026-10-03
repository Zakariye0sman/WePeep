"use client";

// The publisher's picture for a news story (a small copy served by this site). If it cannot be had, nothing is shown
// in its place: no grey box, no stand-in.
import { useState } from "react";

export function NewsPicture({ id, className = "", frame = "" }: { id: string; className?: string; frame?: string }) {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  return (
    <span className={`block ${frame}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a small copy this site serves itself, already sized */}
      <img
        src={`/news/image/${id}`}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setGone(true)}
        // (a picture that failed before the page came alive never fires onError for it: noticed here instead)
        ref={(element) => {
          if (element?.complete && element.naturalWidth === 0) setGone(true);
        }}
        className={`block bg-surface object-cover ${className}`}
      />
    </span>
  );
}
