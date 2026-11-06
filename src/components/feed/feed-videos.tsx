"use client";

// The videos on the cards of a feed (Home, a place, a profile, what a search found) behave as they do in the feeds
// people know: the one in front of the reader plays by itself, without sound until they turn it on, and the others
// wait; the space bar pauses it and plays it again; the down and up arrows go to the next video and the one before.
// (The clips page, one clip to a screen, has its own: components/clips/clip-feed.tsx.)
//
// What the reader does with a video's own controls is theirs: one they stop stays stopped until they have moved on to
// another (it plays again when they come back to it), and one they start is the only one playing. Nothing plays by
// itself for someone whose device asks for less motion.
import { useEffect, useRef } from "react";

import { autoplayOn } from "@/components/feed/autoplay";
import { watchFeedKeys } from "@/components/clips/feed-keys";
import { inFront, videoToward } from "@/lib/clips/feed";
import { floating } from "@/components/media/media-extras";

/** `watch`: what is in the list (the posts' ids). When it changes, the list's videos are looked for again. */
export function FeedVideos({ watch, children }: { watch: string; children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const videos = [...(root.current?.querySelectorAll<HTMLVideoElement>("video[data-feed-video]") ?? [])];
    if (videos.length === 0) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    /** How much of each is on the screen. */
    const shares = videos.map(() => 0);
    /** Stopped by the reader. */
    const stopped = new WeakSet<HTMLVideoElement>();
    /** What this code has just asked of a video: a play or a pause that was not asked for here was the reader's. */
    const asked = new WeakMap<HTMLVideoElement, "play" | "pause">();
    // (a video plays by itself only without sound: browsers allow nothing else, and nobody wants a page to start talking)
    for (const video of videos) video.muted = true;

    const start = (video: HTMLVideoElement) => {
      asked.set(video, "play");
      video.play().catch((error: unknown) => {
        if (asked.get(video) === "play") asked.delete(video);
        // Refused for its sound, which the reader had turned on (a browser starts nothing with sound unasked): it
        // starts without. Anything else is left as it is: above all a video stopped again before it had begun (on a
        // slow connection), which must stay stopped.
        const refused = error instanceof DOMException && error.name === "NotAllowedError";
        if (!refused || video.muted) return;
        video.muted = true;
        start(video);
      });
    };
    const halt = (video: HTMLVideoElement) => {
      // (nor one playing in a corner, picture-in-picture, which the reader asked to keep while scrolling)
      if (video.paused || floating(video)) return;
      asked.set(video, "pause");
      video.pause();
    };
    const settle = () => {
      const front = inFront(shares);
      videos.forEach((video, index) => {
        if (index === front) return;
        halt(video);
        // (the reader has moved on, to another video or past this one: it plays again when they come back to it)
        if (front !== -1 || shares[index] === 0) stopped.delete(video);
      });
      const video = front === -1 ? null : videos[front];
      // (not by themselves where the reader switched that off or the phone saves data, nor behind a cover)
      if (video && video.paused && !stopped.has(video) && !still && autoplayOn() && !video.closest("[data-covered]")) start(video);
    };
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const index = videos.indexOf(entry.target as HTMLVideoElement);
          if (index !== -1) shares[index] = entry.isIntersecting ? entry.intersectionRatio : 0;
        }
        settle();
      },
      { threshold: [0, 0.2, 0.4, 0.6, 0.8, 1] },
    );
    for (const video of videos) watcher.observe(video);

    const onPause = (event: Event) => {
      const video = event.target as HTMLVideoElement;
      if (asked.get(video) === "pause") return void asked.delete(video);
      if (!video.ended) stopped.add(video);
    };
    const onPlay = (event: Event) => {
      const video = event.target as HTMLVideoElement;
      if (asked.get(video) === "play") return void asked.delete(video);
      stopped.delete(video);
      for (const other of videos) if (other !== video) halt(other);
    };
    for (const video of videos) {
      video.addEventListener("pause", onPause);
      video.addEventListener("play", onPlay);
    }

    const stopKeys = watchFeedKeys({
      space: () => {
        const front = inFront(shares);
        if (front === -1) return false;
        const video = videos[front];
        if (video.paused) {
          stopped.delete(video);
          start(video);
        } else {
          stopped.add(video);
          halt(video);
        }
        return true;
      },
      arrow: (down) => {
        const middles = videos.map((video) => {
          const box = video.getBoundingClientRect();
          return box.top + box.height / 2;
        });
        const to = videoToward(middles, window.innerHeight / 2, down, inFront(shares));
        if (to === -1) return false;
        videos[to].scrollIntoView({ behavior: "smooth", block: "center" });
        return true;
      },
    });
    return () => {
      watcher.disconnect();
      stopKeys();
      for (const video of videos) {
        video.removeEventListener("pause", onPause);
        video.removeEventListener("play", onPlay);
      }
    };
  }, [watch]);
  return <div ref={root}>{children}</div>;
}
