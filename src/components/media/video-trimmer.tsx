"use client";

// Trimming a video and taking off its sound (lib/media/video-edits.ts), before it is posted: the part kept is chosen with
// the two handles on a strip of its pictures, and plays round and round as it will be shown. Nothing is cut here: the
// video and what was chosen go to the site, which makes the trimmed copy and keeps nothing of the rest
// (lib/media/blur-video.ts). Full screen, like the picture editor.
import { useEffect, useRef, useState } from "react";

import { TRIM_SHORTEST, VIDEO_EDIT_MAX_SECONDS, clock, type VideoEdits } from "@/lib/media/video-edits";

/** Pictures along the strip under the handles. */
const FRAMES = 8;

/**
 * A video's length. A recording made in a browser often has none written in it (the browser says "Infinity"): it is
 * then found by going to the end, and the video is put back at its start.
 */
export function lengthOf(video: HTMLVideoElement): Promise<number> {
  return new Promise((resolve, reject) => {
    const known = () => Number.isFinite(video.duration) && video.duration > 0;
    let sought = false;
    const timer = setTimeout(() => finish(new Error("its length could not be found")), 10_000);
    function finish(error?: Error) {
      clearTimeout(timer);
      video.removeEventListener("durationchange", check);
      video.removeEventListener("loadedmetadata", begin);
      video.removeEventListener("error", failed);
      if (error) return reject(error);
      if (sought) video.currentTime = 0;
      resolve(video.duration);
    }
    function check() {
      if (known()) finish();
    }
    function failed() {
      finish(new Error("it cannot be read here"));
    }
    function begin() {
      if (known()) return finish();
      sought = true;
      video.addEventListener("durationchange", check);
      video.currentTime = 1e9;   // (the browser reads to the end, and then knows)
    }
    video.addEventListener("error", failed);
    if (video.readyState >= 1) begin();
    else video.addEventListener("loadedmetadata", begin, { once: true });
  });
}

function seekTo(video: HTMLVideoElement, at: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      video.removeEventListener("seeked", arrived);
      reject(new Error("too slow"));
    }, 4000);
    function arrived() {
      clearTimeout(timer);
      resolve();
    }
    video.addEventListener("seeked", arrived, { once: true });
    video.currentTime = at;
  });
}

const hundredths = (seconds: number) => Math.round(seconds * 100) / 100;
/** Where a time is along the strip: a handle's middle never goes past the strip's ends, so neither do the marks. */
const along = (fraction: number) => `calc(0.5rem + (100% - 1rem) * ${Math.min(1, Math.max(0, fraction))})`;

export function VideoTrimmer({ video, start, onDone, onCancel }: { video: Blob; start: VideoEdits | null; onDone: (edits: VideoEdits | null) => void; onCancel: () => void }) {
  const player = useRef<HTMLVideoElement>(null);
  const first = useRef(start);
  const [length, setLength] = useState(0);
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(0);
  const [mute, setMute] = useState(start?.mute ?? false);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [frames, setFrames] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  // the video, straight from the device; the part kept as it was left, if it was trimmed before
  useEffect(() => {
    const element = player.current;
    if (!element) return;
    const url = URL.createObjectURL(video);
    element.src = url;
    let live = true;
    lengthOf(element)
      .then((found) => {
        if (!live) return;
        const end = Math.min(found, first.current?.trim?.end ?? found);
        const begin = Math.max(0, Math.min(first.current?.trim?.start ?? 0, end - TRIM_SHORTEST));
        setLength(found);
        setFrom(begin);
        setTo(end);
        element.currentTime = begin;
      })
      .catch(() => live && setProblem("This video cannot be shown in this browser, so it cannot be trimmed here."));
    return () => {
      live = false;
      element.pause();
      element.removeAttribute("src");
      element.load();
      URL.revokeObjectURL(url);
    };
  }, [video]);

  // the strip: a picture from each eighth of the video, one after another as they are found (without them, the
  // handles work all the same)
  useEffect(() => {
    if (!length) return;
    let live = true;
    const element = document.createElement("video");
    element.muted = true;
    element.playsInline = true;
    element.preload = "auto";
    const url = URL.createObjectURL(video);
    element.src = url;
    void (async () => {
      try {
        await lengthOf(element);
        const canvas = document.createElement("canvas");
        const made: string[] = [];
        for (let index = 0; index < FRAMES && live; index += 1) {
          await seekTo(element, ((index + 0.5) * length) / FRAMES);
          if (!element.videoWidth || !element.videoHeight) break;
          canvas.height = 112;
          canvas.width = Math.max(1, Math.round((112 * element.videoWidth) / element.videoHeight));
          canvas.getContext("2d")?.drawImage(element, 0, 0, canvas.width, canvas.height);
          made.push(canvas.toDataURL("image/jpeg", 0.6));
          if (live) setFrames([...made]);
        }
      } catch {
        /* the strip stays plain */
      }
    })();
    return () => {
      live = false;
      element.removeAttribute("src");
      element.load();
      URL.revokeObjectURL(url);
    };
  }, [video, length]);

  useEffect(() => {
    if (player.current) player.current.muted = mute;
  }, [mute]);

  // playing: only the part kept, round and round, the mark moving along the strip with it
  useEffect(() => {
    if (!playing) return;
    let frame = requestAnimationFrame(function step() {
      const element = player.current;
      if (element) {
        if (element.currentTime >= to - 0.03) element.currentTime = from;
        setAt(element.currentTime);
      }
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, from, to]);

  function playOrPause() {
    const element = player.current;
    if (!element || !length) return;
    if (!element.paused) return element.pause();
    if (element.currentTime < from || element.currentTime >= to - 0.05) element.currentTime = from;
    void element.play().catch(() => undefined);
  }

  /** A handle moved: the video shows the picture it is on. */
  function show(time: number) {
    const element = player.current;
    if (!element) return;
    element.pause();
    element.currentTime = time;
    setAt(time);
  }

  const trimmed = length > 0 && (from > 0.05 || to < length - 0.05);
  const tooLong = trimmed && to - from > VIDEO_EDIT_MAX_SECONDS + 1;
  function finish() {
    player.current?.pause();
    onDone(trimmed || mute ? { trim: trimmed ? { start: hundredths(from), end: hundredths(to) } : null, mute } : null);
  }

  const round = (on: boolean) => `flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${on ? "bg-white text-black" : "bg-white/15 text-white"} disabled:opacity-40`;
  return (
    <section className="fixed inset-0 z-[70] flex flex-col bg-black text-white" aria-label="Trim the video" data-video-trimmer>
      <div className="flex items-center justify-between gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button type="button" className="rounded-full px-3 py-2 font-semibold" onClick={onCancel}>Cancel</button>
        <button type="button" className={round(mute)} aria-pressed={mute} aria-label="Without sound" title="Without sound" onClick={() => setMute(!mute)}>
          {mute ? (
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H2v6h4l5 4zM23 9l-6 6M17 9l6 6" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /></svg>
          )}
        </button>
        <button type="button" className="rounded-full bg-white px-4 py-2 font-semibold text-black disabled:opacity-50" onClick={finish} disabled={!length || tooLong}>Done</button>
      </div>

      <div className="relative min-h-0 flex-1">
        <video
          ref={player}
          playsInline
          preload="auto"
          className="absolute inset-0 h-full w-full object-contain"
          aria-label="The video"
          onClick={playOrPause}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onSeeked={(event) => setAt(event.currentTarget.currentTime)}
          onEnded={(event) => {
            // (the part kept runs to the very end: round again)
            event.currentTarget.currentTime = from;
            void event.currentTarget.play().catch(() => undefined);
          }}
        />
      </div>

      <div className="space-y-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3">
          <button type="button" className={round(false)} aria-label={playing ? "Pause" : "Play"} onClick={playOrPause} disabled={!length}>
            {playing ? (
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="currentColor"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
            )}
          </button>
          <div className="relative h-14 min-w-0 flex-1 overflow-hidden rounded-lg bg-white/10" role="group" aria-label="The part kept">
            <div className="flex h-full" aria-hidden="true">
              {frames.map((frame, index) => (
                // eslint-disable-next-line @next/next/no-img-element -- a picture from the video, made on this device
                <img key={index} src={frame} alt="" className="h-full min-w-0 flex-1 object-cover" />
              ))}
            </div>
            {length ? (
              <>
                <div className="pointer-events-none absolute inset-y-0 left-0 bg-black/65" style={{ width: along(from / length) }} />
                <div className="pointer-events-none absolute inset-y-0 right-0 bg-black/65" style={{ width: `calc(100% - ${along(to / length)})` }} />
                <div className="pointer-events-none absolute inset-y-0 border-y-[3px] border-white" style={{ left: along(from / length), right: `calc(100% - ${along(to / length)})` }} />
                <div className="pointer-events-none absolute inset-y-1 w-0.5 -translate-x-1/2 rounded bg-white" style={{ left: along(at / length) }} />
                {/* (the start's handle goes on top in the right half, so two handles brought together can still be parted) */}
                <input
                  type="range"
                  className="trim-handle"
                  style={{ zIndex: from > length / 2 ? 3 : 2 }}
                  aria-label="Start"
                  aria-valuetext={clock(from)}
                  min={0}
                  max={length}
                  step={0.1}
                  value={from}
                  onChange={(event) => {
                    const value = Math.max(0, Math.min(Number(event.target.value), to - TRIM_SHORTEST));
                    setFrom(value);
                    show(value);
                  }}
                />
                <input
                  type="range"
                  className="trim-handle"
                  style={{ zIndex: 2 }}
                  aria-label="End"
                  aria-valuetext={clock(to)}
                  min={0}
                  max={length}
                  step={0.1}
                  value={to}
                  onChange={(event) => {
                    const value = Math.min(length, Math.max(Number(event.target.value), from + TRIM_SHORTEST));
                    setTo(value);
                    show(value);
                  }}
                />
              </>
            ) : null}
          </div>
        </div>
        <p className="text-center text-sm tabular-nums text-white/80" role="status">
          {length ? `Keeps ${clock(to - from)} of ${clock(length)}${mute ? ", without sound" : ""}` : " "}
        </p>
        {tooLong ? <p role="alert" className="text-center text-sm font-semibold text-[#ffb4a8]">Keep {VIDEO_EDIT_MAX_SECONDS / 60} minutes or less.</p> : null}
        {problem ? <p role="alert" className="text-center text-sm font-semibold text-[#ffb4a8]">{problem}</p> : null}
      </div>
    </section>
  );
}

/** A video as it will be posted: only the part kept, round and round, and without sound if that is taken off. */
export function TrimmedVideo({ url, edits, className, label }: { url: string; edits: VideoEdits | null | undefined; className?: string; label: string }) {
  const element = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const start = edits?.trim?.start ?? null;
  const end = edits?.trim?.end ?? null;
  const mute = edits?.mute ?? false;

  useEffect(() => {
    if (element.current) element.current.muted = mute;
  }, [mute]);
  useEffect(() => {
    if (element.current && start !== null) element.current.currentTime = start;
  }, [start, end]);
  useEffect(() => {
    if (!playing || start === null || end === null) return;
    let frame = requestAnimationFrame(function step() {
      const video = element.current;
      if (video && (video.currentTime >= end - 0.03 || video.currentTime < start - 0.25)) video.currentTime = start;
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, start, end]);

  return (
    <video
      ref={element}
      src={url}
      className={className}
      controls
      playsInline
      loop={start === null}
      aria-label={label}
      onPlay={() => setPlaying(true)}
      onPause={() => setPlaying(false)}
      onEnded={(event) => {
        if (start === null) return;
        event.currentTarget.currentTime = start;
        void event.currentTarget.play().catch(() => undefined);
      }}
    />
  );
}
