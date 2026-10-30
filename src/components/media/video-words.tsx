"use client";

// Putting words on a video before it is posted (lib/media/video-words.ts): captions at its foot and labels at its top,
// each from a moment of it for a while. The video plays here with them over it, as it will be seen; "Add words here"
// starts one at the moment it is at. Times are of the recording as it is here: a trim made too moves them with it
// (the site does that as it makes the trimmed copy).
import { useEffect, useMemo, useRef, useState } from "react";

import { WORDS_MAX, WORD_LENGTH, WORD_SHORTEST, WORD_TEXT_MAX, wordsAt, type VideoWord } from "@/lib/media/video-words";

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, "0")}`;
const tenths = (seconds: number) => Math.round(seconds * 10) / 10;

export function VideoWordsEditor({ video, start, onDone, onCancel }: { video: Blob; start: readonly VideoWord[]; onDone: (words: VideoWord[]) => void; onCancel: () => void }) {
  const url = useMemo(() => URL.createObjectURL(video), [video]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const player = useRef<HTMLVideoElement>(null);
  const [words, setWords] = useState<VideoWord[]>(() => start.map((word) => ({ ...word })));
  const [now, setNow] = useState(0);
  const [length, setLength] = useState<number | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => {
    if (focus !== null) inputs.current[focus]?.focus();
  }, [focus]);

  const change = (at: number, next: Partial<VideoWord>) => setWords((list) => list.map((word, index) => (index === at ? { ...word, ...next } : word)));

  function add() {
    if (words.length >= WORDS_MAX) return;
    const from = tenths(player.current?.currentTime ?? 0);
    const to = tenths(length ? Math.min(length, from + WORD_LENGTH) : from + WORD_LENGTH);
    setWords((list) => [...list, { at: from, until: Math.max(to, from + WORD_SHORTEST), text: "", top: false }]);
    setFocus(words.length);
  }

  function done() {
    onDone(words.filter((word) => word.text.trim() && word.until - word.at >= WORD_SHORTEST).map((word) => ({ ...word, text: word.text.trim() })).sort((one, other) => one.at - other.at));
  }

  const showing = wordsAt(words.filter((word) => word.text.trim()), now);
  return (
    <div className="fixed inset-0 z-[70] flex flex-col overflow-y-auto bg-black text-white" role="dialog" aria-modal="true" aria-label="Words on the video" data-video-words>
      <div className="relative mx-auto w-full max-w-xl shrink-0">
        <video
          ref={player}
          src={url}
          controls
          playsInline
          className="max-h-[45dvh] w-full bg-black object-contain"
          onTimeUpdate={(event) => setNow(event.currentTarget.currentTime)}
          onSeeked={(event) => setNow(event.currentTarget.currentTime)}
          onLoadedMetadata={(event) => setLength(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : null)}
        />
        {/* (as it will be seen: labels at the top, captions at the foot) */}
        <div className="pointer-events-none absolute inset-x-0 top-3 flex flex-col items-center gap-1 px-4">
          {showing.filter((word) => word.top).map((word, at) => <span key={at} className="rounded bg-black/70 px-2 py-0.5 text-center font-semibold">{word.text}</span>)}
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-14 flex flex-col items-center gap-1 px-4">
          {showing.filter((word) => !word.top).map((word, at) => <span key={at} className="rounded bg-black/70 px-2 py-0.5 text-center">{word.text}</span>)}
        </div>
      </div>

      <div className="mx-auto w-full max-w-xl flex-1 space-y-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-white/80">Captions go along the foot, labels at the top. They are shown over the video, not added to it.</p>
          <button type="button" className="shrink-0 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black disabled:opacity-40" onClick={add} disabled={words.length >= WORDS_MAX}>
            Add words at {clock(now)}
          </button>
        </div>
        <ol className="space-y-3">
          {words.map((word, at) => (
            <li key={at} className="rounded-lg bg-white/10 p-3" data-word={at}>
              <label className="sr-only" htmlFor={`word-${at}`}>Words {at + 1}</label>
              <input
                id={`word-${at}`}
                ref={(element) => {
                  inputs.current[at] = element;
                }}
                value={word.text}
                maxLength={WORD_TEXT_MAX}
                onChange={(event) => change(at, { text: event.target.value })}
                placeholder={word.top ? "Mill Street, 3 p.m." : "What is said, or what is happening"}
                className="w-full rounded bg-black/40 p-2 text-white placeholder:text-white/50"
              />
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <label className="flex items-center gap-1">
                  From
                  <input type="number" min={0} step={0.1} value={word.at} onChange={(event) => change(at, { at: Math.max(0, tenths(Number(event.target.value) || 0)) })} className="w-20 rounded bg-black/40 p-1 text-white" />
                </label>
                <label className="flex items-center gap-1">
                  to
                  <input type="number" min={0} step={0.1} value={word.until} onChange={(event) => change(at, { until: tenths(Number(event.target.value) || 0) })} className="w-20 rounded bg-black/40 p-1 text-white" />
                </label>
                <select value={word.top ? "top" : "foot"} onChange={(event) => change(at, { top: event.target.value === "top" })} className="rounded bg-black/40 p-1 text-white" aria-label="Where it goes">
                  <option value="foot" className="text-black">Caption (foot)</option>
                  <option value="top" className="text-black">Label (top)</option>
                </select>
                <button type="button" className="ml-auto underline" onClick={() => setWords((list) => list.filter((_, index) => index !== at))}>Take off</button>
              </div>
              {word.until - word.at < WORD_SHORTEST ? <p className="mt-1 text-sm text-red-300">It ends before it starts: give it half a second at least.</p> : null}
            </li>
          ))}
        </ol>
        {words.length === 0 ? <p className="text-sm text-white/70">Play the video to the moment the words belong to, then add them.</p> : null}
        <div className="flex gap-3 pt-2">
          <button type="button" className="flex-1 rounded-full border border-white/50 px-4 py-3 font-semibold" onClick={onCancel}>Cancel</button>
          <button type="button" className="flex-1 rounded-full bg-white px-4 py-3 font-semibold text-black" onClick={done}>Done</button>
        </div>
      </div>
    </div>
  );
}
