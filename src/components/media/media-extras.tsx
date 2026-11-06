"use client";

// What a post's pictures and videos have over them, besides the picture itself (the owner, 5 November 2026, from what
// other apps have):
//   - "ALT" on a picture or a video its reporter described (as X, Bluesky and Mastodon show it): a tap shows the
//     description over it, and another hides it. Screen readers have always been read it; now anyone can see it is there.
//   - On a video in a post: its speed (the clips' choices, components/media/speed.ts), and picture-in-picture, where the
//     phone has it, so it goes on playing in a corner while the reader scrolls (components/feed/feed-videos.tsx leaves it
//     playing).
import { useEffect, useState, useSyncExternalStore } from "react";

import { nextSpeed, speedWord } from "@/components/media/speed";

const chip = "rounded-full bg-black/65 px-2 py-0.5 text-xs font-semibold text-white hover:bg-black/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white";

/** "ALT", and the description when it is asked for. `at`: where the chip sits on the picture. */
export function AltBadge({ text, at = "bottom-2 right-2" }: { text: string; at?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`absolute ${at} ${chip}`} aria-expanded={open} aria-label={open ? "Hide the description" : "Show the description"} onClick={() => setOpen((now) => !now)} data-alt>
        ALT
      </button>
      {open ? (
        <p className="absolute inset-x-2 bottom-10 max-h-[60%] overflow-y-auto rounded-xl bg-black/85 p-3 text-sm text-white" role="note" data-alt-text>
          {text}
        </p>
      ) : null}
    </>
  );
}

type Floatable = HTMLVideoElement & { webkitSupportsPresentationMode?: (mode: string) => boolean; webkitSetPresentationMode?: (mode: string) => void; webkitPresentationMode?: string };

const never = () => () => {};
/** Whether this phone can float a video in a corner (Chrome and Android's way, or Safari's). */
const canFloat = () =>
  typeof document !== "undefined" &&
  (Boolean(document.pictureInPictureEnabled) || typeof (document.createElement("video") as Floatable).webkitSupportsPresentationMode === "function");

/** Whether a video is playing in a corner now. */
export const floating = (video: HTMLVideoElement): boolean =>
  (typeof document !== "undefined" && document.pictureInPictureElement === video) || (video as Floatable).webkitPresentationMode === "picture-in-picture";

/** A video's speed, and picture-in-picture where the phone has it. */
export function VideoExtras({ video, at = "right-2 top-2" }: { video: React.RefObject<HTMLVideoElement | null>; at?: string }) {
  const [speed, setSpeed] = useState(1);
  const pip = useSyncExternalStore(never, canFloat, () => false);
  useEffect(() => {
    if (video.current) video.current.playbackRate = speed;
  }, [speed, video]);
  async function float() {
    const element = video.current as Floatable | null;
    if (!element) return;
    try {
      if (floating(element)) {
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else element.webkitSetPresentationMode?.("inline");
      } else if (typeof element.requestPictureInPicture === "function" && document.pictureInPictureEnabled) {
        await element.requestPictureInPicture();
      } else {
        element.webkitSetPresentationMode?.("picture-in-picture");
      }
    } catch {
      /* the phone said no (a video not loaded yet, or the setting off): nothing changes */
    }
  }
  return (
    <span className={`absolute ${at} flex gap-1`}>
      <button type="button" className={`${chip} tabular-nums`} onClick={() => setSpeed(nextSpeed)} aria-label={`Speed: ${speedWord(speed)}. Change it`} data-speed>
        {speedWord(speed)}
      </button>
      {pip ? (
        <button type="button" className={chip} onClick={() => void float()} aria-label="Play in a corner while you scroll" title="Picture in picture" data-pip>
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><rect x="12" y="12" width="7" height="5" rx="1" fill="currentColor" /></svg>
        </button>
      ) : null}
    </span>
  );
}
