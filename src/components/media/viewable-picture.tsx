"use client";

// A picture on a post's own page: a tap opens it full screen, with the post's other pictures a swipe away
// (components/media/photo-viewer.tsx); two taps like the post, in the app, with a heart.
import { useRouter } from "next/navigation";
import { useState } from "react";

import { HeartBursts, inTheApp, likeOnce, signInFor, useBursts } from "@/components/clips/heart-burst";
import { PhotoViewer, type Picture } from "@/components/media/photo-viewer";
import { useTaps } from "@/components/media/taps";

export function ViewablePicture({ postId, pictures, index, width, height }: { postId: string; pictures: Picture[]; index: number; width: number | null; height: number | null }) {
  const router = useRouter();
  const [viewing, setViewing] = useState(false);
  const { bursts, burst, gone } = useBursts();
  const taps = useTaps({
    onTap: () => setViewing(true),
    onDoubleTap: (spot) => {
      if (!inTheApp()) return;   // (the website is for looking around)
      burst(spot);
      void likeOnce(postId).then((likes) => {
        if (likes === "sign in") router.push(signInFor());
        else if (likes !== null) router.refresh();   // (the page's count of likes follows)
      });
    },
  });
  const picture = pictures[index];
  if (!picture) return null;
  return (
    <span className="relative inline-block max-w-full align-top">
      <button
        type="button"
        className="block max-w-full"
        aria-label={picture.altText ? `Open the picture: ${picture.altText}` : "Open the picture"}
        {...taps}
        onClick={(event) => event.detail === 0 && setViewing(true)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded picture served by this site, stripped of its hidden details */}
        <img src={`/media/${picture.id}`} alt={picture.altText ?? ""} width={width ?? undefined} height={height ?? undefined} draggable={false} className="h-auto max-h-[70vh] w-auto max-w-full rounded-lg border border-rule" />
      </button>
      <HeartBursts bursts={bursts} onGone={gone} />
      {viewing ? <PhotoViewer pictures={pictures} start={index} onClose={() => setViewing(false)} /> : null}
    </span>
  );
}
