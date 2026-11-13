"use client";

// The multi-angle viewer (the owner's spec, 29 October 2026, one of "the ones that would stand out most": "when several
// people film the same event, sync their videos by timestamp and let viewers swipe between angles of the same moment").
// Every video of an event on one clock: each starts at the time it was recorded (lib/events/angles.ts). Going to
// another angle, by a swipe, the arrows or its picture below, keeps the moment: it opens at the same time, if it was
// recording then, or else at its start, and says so. The strip along the foot shows when each angle was recording,
// with where the moment is; a tap on it goes there.
import { useEffect, useRef, useState } from "react";
import { SensitiveCover } from "@/components/posts/sensitive-cover";

export type Angle = { id: string; postId: string; by: string; startsAt: number; seconds: number; estimated: boolean; sensitive?: boolean };

const clockTime = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function AngleViewer({ angles }: { angles: Angle[] }) {
  const video = useRef<HTMLVideoElement>(null);
  const [at, setAt] = useState(0);
  /** The moment on the shared clock (milliseconds), and what to say about the last move. */
  const [moment, setMoment] = useState(angles[0]?.startsAt ?? 0);
  const [said, setSaid] = useState<string | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const angle = angles[at];
  const from = Math.min(...angles.map((one) => one.startsAt));
  const to = Math.max(...angles.map((one) => one.startsAt + one.seconds * 1000));
  const span = Math.max(1, to - from);

  /** Goes to an angle at a moment: there if it was recording then, otherwise at its nearest edge. */
  function go(index: number, when = moment) {
    const next = angles[(index + angles.length) % angles.length];
    const offset = (when - next.startsAt) / 1000;
    const within = offset >= 0 && offset <= next.seconds;
    setAt((index + angles.length) % angles.length);
    setSaid(within ? null : offset < 0 ? `This angle starts at ${clockTime(next.startsAt)}, after that moment.` : `This angle ended at ${clockTime(next.startsAt + next.seconds * 1000)}, before that moment.`);
    pending.current = Math.min(Math.max(offset, 0), next.seconds);
  }
  /** Where the next video is to start, once it has loaded. */
  const pending = useRef<number | null>(0);

  useEffect(() => {
    const player = video.current;
    if (!player) return;
    const seek = () => {
      if (pending.current !== null) {
        player.currentTime = pending.current;
        pending.current = null;
      }
    };
    if (player.readyState >= 1) seek();
    player.addEventListener("loadedmetadata", seek);
    return () => player.removeEventListener("loadedmetadata", seek);
  }, [at]);

  if (!angle) return null;
  return (
    <div className="space-y-3">
      <div
        className="relative overflow-hidden rounded-xl bg-black"
        onPointerDown={(event) => {
          swipe.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerUp={(event) => {
          const start = swipe.current;
          swipe.current = null;
          if (!start) return;
          const dx = event.clientX - start.x;
          if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(event.clientY - start.y)) go(at + (dx < 0 ? 1 : -1));
        }}
      >
        {/* (an upsetting angle covered until the watcher chooses to see it, and never playing by itself meanwhile:
            components/posts/sensitive-cover.tsx) */}
        <SensitiveCover key={angle.id} sensitive={Boolean(angle.sensitive)}>
          <video
            key={angle.id}
            ref={video}
            src={`/media/${angle.id}`}
            poster={`/media/${angle.id}/small`}
            controls
            playsInline
            muted
            autoPlay={!angle.sensitive}
            className="max-h-[65vh] w-full bg-black"
            aria-label={`Angle ${at + 1} of ${angles.length}, by ${angle.by}`}
            onTimeUpdate={(event) => setMoment(angle.startsAt + event.currentTarget.currentTime * 1000)}
          />
        </SensitiveCover>
        <button type="button" className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white" onClick={() => go(at - 1)} aria-label="The angle before">‹</button>
        <button type="button" className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white" onClick={() => go(at + 1)} aria-label="The next angle">›</button>
      </div>
      <p className="flex flex-wrap items-center justify-between gap-2 text-sm" aria-live="polite">
        <span>
          Angle {at + 1} of {angles.length}, by <strong>{angle.by}</strong> · <span className="tabular-nums">{clockTime(moment)}</span>
          {angle.estimated ? <span className="text-ink-soft"> (its time is estimated from when it was posted)</span> : null}
        </span>
        <a href={`/post/${angle.postId}`} className="link">Its report</a>
      </p>
      {said ? <p className="text-sm text-ink-soft">{said}</p> : null}

      {/* when each angle was recording, on the shared clock; the line is the moment */}
      <div className="rounded-2xl bg-surface p-2" role="group" aria-label="When each angle was recording">
        <div className="relative">
        <ol className="space-y-2">
          {angles.map((one, index) => (
            <li key={one.id} className="relative h-6">
              <button
                type="button"
                className={`absolute inset-y-0 rounded ${index === at ? "bg-brand" : "bg-rule-strong"} min-w-2`}
                style={{ left: `${((one.startsAt - from) / span) * 100}%`, width: `${Math.max(1, ((one.seconds * 1000) / span) * 100)}%` }}
                onClick={() => go(index)}
                aria-label={`Angle ${index + 1}, by ${one.by}, from ${clockTime(one.startsAt)}`}
                aria-pressed={index === at}
              />
            </li>
          ))}
        </ol>
        <span className="pointer-events-none absolute inset-y-0 w-0.5 bg-[color:var(--breaking)]" style={{ left: `${Math.min(100, Math.max(0, ((moment - from) / span) * 100))}%` }} aria-hidden="true" />
        </div>
        <p className="mt-1 flex justify-between text-xs text-ink-soft tabular-nums">
          <span>{clockTime(from)}</span>
          <span>{clockTime(to)}</span>
        </p>
      </div>
    </div>
  );
}
