"use client";

// A post's pictures and videos on its card (the owner, 15 October 2026: "A post with several photos shows only the
// first in the feed, with no swipeable carousel"): one at a time and a swipe apart, with dots saying how many there are
// and which is shown, and arrows for a mouse. A tap on a picture opens it full screen (components/media/photo-viewer.tsx);
// two taps like the post, in the app, with a heart. A video plays as the feeds' videos do (components/feed/feed-videos.tsx),
// with its own controls, its speed and picture-in-picture; "ALT" on what its reporter described
// (components/media/media-extras.tsx).
//
// A clip (a short video or a picture made with the app's camera) is different (the owner, 22 October 2026: "if you tap
// on a short form video on the home page you enter a separate area on the app where you can continually scroll"): it
// plays silently on the card with nothing over it, a tap opens the clips with it first (components/clips/clip-feed.tsx), and
// two taps like it.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { AltBadge, VideoExtras } from "@/components/media/media-extras";
import { nextSpeed } from "@/components/media/speed";

import { HeartBursts, inTheApp, likeOnce, signInFor, useBursts } from "@/components/clips/heart-burst";
import { useCaptions } from "@/components/media/captions";
import { useLowData } from "@/components/feed/low-data";
import { PhotoViewer, type Picture } from "@/components/media/photo-viewer";
import { useTaps, type Spot } from "@/components/media/taps";

export type CardMedia = { id: string; kind: string; altText: string | null; width: number | null; height: number | null; edits?: string | null; words?: unknown; autoWords?: unknown };

/** The shape all of a card's pictures are shown in: the first one's own, kept between tall (4:5) and wide (1.91:1). */
function shapeOf(first: CardMedia): number {
  const own = first.width && first.height ? first.width / first.height : first.kind === "VIDEO" ? 16 / 9 : 4 / 3;
  return Math.min(1.91, Math.max(0.8, own));
}

function PictureSlide({ item, onOpen, onLike }: { item: CardMedia; onOpen: () => void; onLike: (spot: Spot) => void }) {
  const taps = useTaps({ onTap: onOpen, onDoubleTap: onLike });
  const low = useLowData();   // (the small picture, using less data: components/feed/low-data.ts)
  // (while the picture comes, the small one the site makes of it, blurred, as Instagram and Facebook do: never a blank box)
  const [arrived, setArrived] = useState(false);
  return (
    <button
      type="button"
      className="relative block h-full w-full"
      aria-label={`${item.altText ? `Open the picture: ${item.altText}` : "Open the picture"}${item.edits ? " (edited)" : ""}`}
      {...taps}
      // (a key opens it at once; a finger or a mouse is told apart from a double tap first, above)
      onClick={(event) => event.detail === 0 && onOpen()}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded picture served by this site, stripped of its hidden details */}
      {low || arrived ? null : <img src={`/media/${item.id}/small`} alt="" aria-hidden="true" loading="lazy" draggable={false} className="absolute inset-0 h-full w-full scale-110 object-cover blur-xl" data-blur-preview />}
      {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded picture served by this site, stripped of its hidden details */}
      <img src={low ? `/media/${item.id}/small` : `/media/${item.id}`} alt={item.altText ?? ""} loading="lazy" draggable={false} onLoad={() => setArrived(true)} className="relative h-full w-full object-cover" />
      {/* (edited before it was posted: words, a drawing, a filter. It always says so: lib/media/picture-edits.ts) */}
      {item.edits ? <span className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">Edited</span> : null}
    </button>
  );
}

/** A video in a post: its own controls, its speed and picture-in-picture; words its reporter put on it. */
function PostVideo({ item, captions, more }: { item: CardMedia; captions: boolean; more: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [speed, setSpeed] = useState(1);
  useEffect(() => {
    if (!video.current) return;
    video.current.defaultPlaybackRate = speed;
    video.current.playbackRate = speed;
  }, [speed]);
  return (
    <>
      <video
        ref={video}
        data-feed-video
        src={`/media/${item.id}#t=0.1`}
        controls
        muted
        loop
        playsInline
        preload="metadata"
        className="h-full w-full object-contain"
        aria-label={`${item.altText ?? "Video"}${item.edits ? " (edited)" : ""}`}
      >
        {/* (captions and labels its reporter put on it, shown unless switched off: components/media/captions.ts) */}
        {item.words || (Array.isArray(item.autoWords) && item.autoWords.length) ? <track key={String(captions)} kind="captions" src={`/media/${item.id}/words`} srcLang="en" label={item.words ? "Words by the reporter" : "Automatic captions"} default={captions} /> : null}
      </video>
      {/* (under the count of pictures, when there is one) */}
      <VideoExtras video={video} speed={speed} onSpeed={() => setSpeed(nextSpeed)} at={more ? "right-2 top-9" : "right-2 top-2"} />
    </>
  );
}

/** A clip on its card: the whole card's width, playing silently; a tap opens it in the clips, two taps like it. */
function ClipSlide({ item, onOpen, onLike }: { item: CardMedia; onOpen: () => void; onLike: (spot: Spot) => void }) {
  const taps = useTaps({ onTap: onOpen, onDoubleTap: onLike });
  return (
    <button type="button" className="relative block h-full w-full" aria-label={`Watch in the clips${item.altText ? `: ${item.altText}` : ""}`} {...taps} onClick={(event) => event.detail === 0 && onOpen()}>
      {item.kind === "VIDEO" ? (
        <video data-feed-video src={`/media/${item.id}#t=0.1`} muted loop playsInline preload="metadata" className="pointer-events-none h-full w-full object-cover" aria-hidden="true" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- an uploaded picture served by this site, stripped of its hidden details
        <img src={`/media/${item.id}`} alt={item.altText ?? ""} loading="lazy" draggable={false} className="h-full w-full object-cover" />
      )}
      <span className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden="true" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
      </span>
      {item.edits ? <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">Edited</span> : null}
    </button>
  );
}

export function MediaCarousel({ postId, items, clip = false }: { postId: string; items: CardMedia[]; clip?: boolean }) {
  const router = useRouter();
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [viewing, setViewing] = useState<number | null>(null);
  const { bursts, burst, gone } = useBursts();
  const captions = useCaptions();
  const shown = items.filter((item) => item.kind === "IMAGE" || item.kind === "VIDEO");
  if (shown.length === 0) return null;
  const pictures: Picture[] = shown.filter((item) => item.kind === "IMAGE").map(({ id, altText }) => ({ id, altText }));

  function like(spot: Spot) {
    if (!inTheApp()) return;   // (the website is for looking around)
    burst(spot);
    void likeOnce(postId).then((likes) => {
      if (likes === "sign in") router.push(signInFor());
      else if (likes !== null) router.refresh();   // (the card's count of likes follows)
    });
  }
  function step(by: 1 | -1) {
    const element = strip.current;
    if (element) element.scrollBy({ left: by * element.clientWidth, behavior: "smooth" });
  }

  const arrow = "absolute top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/75 focus-visible:flex [@media(hover:hover)]:flex";
  return (
    <div className="mt-3">
      <div className="relative overflow-hidden rounded-2xl bg-surface bg-black" style={{ aspectRatio: clip ? 4 / 5 : shapeOf(shown[0]) }} data-media>
        <div
          ref={strip}
          className="flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          onScroll={(event) => setAt(Math.round(event.currentTarget.scrollLeft / Math.max(1, event.currentTarget.clientWidth)))}
        >
          {shown.map((item, index) => (
            <div key={item.id} className="relative h-full w-full shrink-0 snap-center" aria-roledescription="slide" aria-label={shown.length > 1 ? `${index + 1} of ${shown.length}` : undefined}>
              {clip ? (
                <ClipSlide item={item} onOpen={() => router.push(`/clips?start=${encodeURIComponent(postId)}`)} onLike={like} />
              ) : item.kind === "IMAGE" ? (
                <PictureSlide item={item} onOpen={() => setViewing(pictures.findIndex((picture) => picture.id === item.id))} onLike={like} />
              ) : (
                <PostVideo item={item} captions={captions} more={shown.length > 1} />
              )}
              {item.kind === "VIDEO" && item.edits && !clip ? <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">Edited</span> : null}
              {/* (a picture's ALT sits at its foot; a video's at its head, clear of its controls) */}
              {item.altText ? <AltBadge text={item.altText} at={item.kind === "VIDEO" && !clip ? (item.edits ? "left-16 top-2" : "left-2 top-2") : "bottom-2 right-2"} /> : null}
            </div>
          ))}
        </div>
        <HeartBursts bursts={bursts} onGone={gone} />
        {shown.length > 1 ? (
          <>
            <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold tabular-nums text-white">{at + 1}/{shown.length}</span>
            {at > 0 ? (
              <button type="button" className={`${arrow} left-2`} onClick={() => step(-1)} aria-label="The picture before">
                <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
              </button>
            ) : null}
            {at < shown.length - 1 ? (
              <button type="button" className={`${arrow} right-2`} onClick={() => step(1)} aria-label="The picture after">
                <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
              </button>
            ) : null}
          </>
        ) : null}
      </div>
      {shown.length > 1 ? (
        <div className="mt-2 flex justify-center gap-1.5" aria-hidden="true">
          {shown.map((item, index) => (
            <span key={item.id} className={`h-1.5 rounded-full transition-all ${index === at ? "w-4 bg-brand" : "w-1.5 bg-rule-strong"}`} />
          ))}
        </div>
      ) : null}
      {viewing !== null && viewing >= 0 ? <PhotoViewer pictures={pictures} start={viewing} onClose={() => setViewing(null)} /> : null}
    </div>
  );
}
