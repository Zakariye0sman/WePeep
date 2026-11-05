"use client";

// What a story shows (lib/stories/index.ts): its picture or its video, with its words over it; or its words alone, large, on
// their colour. In the stories (components/stories/story-viewer.tsx), and beside the camera while a duet is recorded.
import type { StoryMedia } from "@/lib/stories/rules";

export function StoryFace({ media, text, background, muted = true, loop = false, ref, onEnded, onLength }: {
  media: StoryMedia | null;
  text: string | null;
  background: string | null;
  muted?: boolean;
  loop?: boolean;
  ref?: React.Ref<HTMLVideoElement>;
  onEnded?: () => void;
  /** A video's length, once it is known (seconds). */
  onLength?: (seconds: number) => void;
}) {
  const words = text ? <p className="pointer-events-none absolute inset-x-4 bottom-28 rounded-xl bg-black/55 p-3 text-center text-lg font-semibold leading-snug text-white">{text}</p> : null;
  if (media?.kind === "VIDEO") {
    return (
      <div className="relative h-full w-full bg-black">
        <video ref={ref} src={`/media/${media.id}`} className="h-full w-full object-contain" playsInline muted={muted} loop={loop} onEnded={onEnded} onLoadedMetadata={(event) => onLength?.(event.currentTarget.duration)} aria-label="A video" />
        {words}
      </div>
    );
  }
  if (media?.kind === "IMAGE") {
    return (
      <div className="relative h-full w-full bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded picture served by this site, stripped of its hidden details */}
        <img src={`/media/${media.id}`} alt="" draggable={false} className="h-full w-full object-contain" />
        {words}
      </div>
    );
  }
  return (
    <div className="flex h-full w-full items-center justify-center p-8 text-center" style={{ background: background ?? "#08753a" }}>
      <p className="whitespace-pre-wrap break-words font-display text-3xl font-semibold leading-snug text-white">{text}</p>
    </div>
  );
}
