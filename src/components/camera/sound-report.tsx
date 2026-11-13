"use client";

// A report in sound alone (the owner's spec, 29 October 2026: "Audio-only reports for situations where filming isn't
// safe"). The camera stays off and the screen stays dark: the phone records sound only, for up to SOUND_MAX_SECONDS.
// What was recorded is listened to, said in a line, and posted as footage is, through the outbox (sent in the
// background, now or once there is a connection). As with every file, its hidden details are removed on the server
// before it is stored (lib/media/process.ts). Opened from the camera ("Sound only").
import { GuessedHint, PlaceInput, useGuessedPlace } from "@/components/places/place-input";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { buzz } from "@/components/shell/haptics";
import { toast } from "@/components/shell/toasts";
import { PLACE_DELAYS, PLACE_DELAY_WORDS, type PlaceDelay } from "@/lib/posts/anonymous";
import { LIMITS } from "@/lib/posts/input";
import { newClientId } from "@/lib/outbox/logic";
import { askToKeep, kickOutbox, putItem } from "@/lib/outbox/store";

/** The longest a sound report can be, in seconds: it simply ends there. */
export const SOUND_MAX_SECONDS = 600;
/** What a phone's recorder can write, best first: MP4 (AAC) plays everywhere; WebM or Ogg is what some offer instead. */
const SOUND_KINDS = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
const SIGN_IN = "/signin?callbackUrl=%2Fcapture%2Fsound";

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

type Taken = { blob: Blob; url: string; name: string; at: number };

export function SoundReport({ viewerId, homePlace, places, safety }: { viewerId: string | null; homePlace: string | null; places: string[]; safety: { anonymous: boolean; placeDelay: PlaceDelay } }) {
  const router = useRouter();
  const recorder = useRef<{ media: MediaRecorder; stream: MediaStream; tick: ReturnType<typeof setInterval> } | null>(null);
  /** Seconds recorded so far, while recording. */
  const [seconds, setSeconds] = useState<number | null>(null);
  const [taken, setTaken] = useState<Taken | null>(null);
  const [words, setWords] = useState("");
  const [place, setPlace] = useState(homePlace ?? "");
  // (where it was heard, guessed from where the phone is now: components/places/place-input.tsx)
  const { guessed, keep: keepPlace } = useGuessedPlace(setPlace, homePlace);
  const [anonymous, setAnonymous] = useState(safety.anonymous);
  const [placeDelay, setPlaceDelay] = useState<PlaceDelay>(safety.placeDelay);
  const [problem, setProblem] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);

  // (the microphone is let go of when the screen is left, and a recording kept nowhere)
  useEffect(() => () => {
    const now = recorder.current;
    if (!now) return;
    clearInterval(now.tick);
    now.media.onstop = null;
    if (now.media.state !== "inactive") now.media.stop();
    now.stream.getTracks().forEach((track) => track.stop());
  }, []);
  useEffect(() => () => {
    if (taken) URL.revokeObjectURL(taken.url);
  }, [taken]);

  async function start() {
    if (!viewerId) return router.push(SIGN_IN);
    setProblem(null);
    const kind = SOUND_KINDS.find((one) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(one));
    if (!kind || !navigator.mediaDevices?.getUserMedia) return setProblem("This phone cannot record sound here.");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } });
    } catch {
      return setProblem("Allow the microphone for WePeep in your phone's settings, then try again.");
    }
    const media = new MediaRecorder(stream, { mimeType: kind, audioBitsPerSecond: 64_000 });
    const pieces: Blob[] = [];
    const began = Date.now();
    media.ondataavailable = (event) => {
      if (event.data.size) pieces.push(event.data);
    };
    media.onstop = () => {
      const now = recorder.current;
      recorder.current = null;
      if (now) clearInterval(now.tick);
      stream.getTracks().forEach((track) => track.stop());
      setSeconds(null);
      if (!pieces.length) return setProblem("Nothing was recorded. Please try again.");
      const type = kind.split(";")[0];
      const blob = new Blob(pieces, { type });
      setTaken({ blob, url: URL.createObjectURL(blob), name: `sound.${type === "audio/mp4" ? "m4a" : type === "audio/ogg" ? "ogg" : "webm"}`, at: began });
      buzz("done");
    };
    const tick = setInterval(() => {
      const gone = (Date.now() - began) / 1000;
      setSeconds(gone);
      if (gone >= SOUND_MAX_SECONDS) stop();
    }, 250);
    recorder.current = { media, stream, tick };
    media.start(1000);
    setSeconds(0);
    buzz("firm");
  }

  function stop() {
    const now = recorder.current;
    if (now && now.media.state !== "inactive") now.media.stop();
  }

  function again() {
    setTaken(null);
    setProblem(null);
  }

  async function post() {
    if (!taken || posting) return;
    if (!viewerId) return router.push(SIGN_IN);
    const said = words.trim();
    if (!said) return setProblem("Say in a line what this is.");
    setPosting(true);
    setProblem(null);
    try {
      askToKeep();
      await putItem({
        id: newClientId(),
        owner: viewerId,
        kind: "post",
        createdAt: Date.now(),
        post: { type: "FOOTAGE", body: said, place: place.trim() || undefined, mediaIds: [], links: [], claims: [], anonymous, ...(place.trim() ? { placeDelay } : {}) },
        draft: null,
        files: [{ key: newClientId(), blob: taken.blob, name: taken.name, blurred: false, capture: { inApp: true, distance: null, at: new Date(taken.at).toISOString() } }],
        state: "waiting",
        problem: null,
        attempts: 0,
        nextTryAt: 0,
        postUrl: null,
        title: null,
        sentAt: null,
      });
      kickOutbox();
      toast({ text: "Your sound report is on its way" });
      router.push("/?tab=following");
    } catch {
      setPosting(false);
      setProblem("The recording could not be kept on this device to send (it may have no room left). Free some space and try again.");
    }
  }

  const recording = seconds !== null;
  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black text-white" data-sound={recording ? "recording" : taken ? "taken" : "ready"}>
      <div className="flex items-center justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <Link href="/capture" aria-label="Back to the camera" title="Back to the camera" className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45">
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </Link>
        <p className="rounded-full bg-white/10 px-3 py-1 text-sm font-semibold">Sound only: the camera is off</p>
        <span className="w-11" />
      </div>

      {taken ? (
        <div className="mx-auto w-full max-w-md flex-1 space-y-4 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {/* (listened to before it is posted) */}
          <audio src={taken.url} controls className="w-full" aria-label="Your recording" />
          <div>
            <label htmlFor="sound-words" className="mb-1 block text-sm font-semibold">What is it?</label>
            <textarea id="sound-words" rows={3} maxLength={LIMITS.body} value={words} onChange={(event) => setWords(event.target.value)} placeholder="Say in a line what can be heard, where and when" className="w-full rounded-lg bg-white/10 p-3 text-white placeholder:text-white/60" />
          </div>
          <div>
            <label htmlFor="sound-place" className="mb-1 block text-sm font-semibold">Where? (town, city or neighbourhood, optional)</label>
            <PlaceInput id="sound-place" value={place} onChange={(next) => { keepPlace(); setPlace(next); }} fallback={places} className="w-full rounded-lg bg-white/10 p-3 text-white" />
            {guessed ? <GuessedHint className="mt-1 text-sm text-white/70" /> : null}
          </div>
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" checked={anonymous} onChange={(event) => setAnonymous(event.target.checked)} />
            <span>Post as &ldquo;Anonymous source&rdquo; <span className="block text-sm text-white/70">Your name and profile are not shown with it. WePeep&apos;s moderators can still see who posted it.</span></span>
          </label>
          {place.trim() ? (
            <label className="flex flex-wrap items-center justify-between gap-2">
              <span>Show where it was made</span>
              <select value={placeDelay} onChange={(event) => setPlaceDelay(Number(event.target.value) as PlaceDelay)} className="rounded-lg bg-white/10 p-2 text-white">
                {PLACE_DELAYS.map((minutes) => <option key={minutes} value={minutes} className="text-black">{PLACE_DELAY_WORDS[minutes]}</option>)}
              </select>
            </label>
          ) : null}
          <p className="text-sm text-white/70">A voice can identify someone, yours too. Hidden details are removed from the file before it is published.</p>
          {problem ? <p role="alert" className="font-semibold text-red-300">{problem}</p> : null}
          <div className="flex gap-3">
            <button type="button" onClick={again} disabled={posting} className="flex-1 rounded-full border border-white/50 px-4 py-3 font-semibold">Record again</button>
            <button type="button" onClick={() => void post()} disabled={posting} className="flex-1 rounded-full bg-white px-4 py-3 font-semibold text-black">{posting ? "Posting…" : "Post"}</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
          {recording ? (
            <p role="timer" aria-live="off" aria-label="Recording" className="flex items-center gap-2 rounded-full bg-red-600 px-3 py-1 font-mono text-lg font-semibold tabular-nums">
              <span className="recording-dot h-2.5 w-2.5 rounded-full bg-white" aria-hidden="true" />
              {clock(seconds ?? 0)}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => (recording ? stop() : void start())}
            aria-label={recording ? "Stop recording" : "Record sound"}
            className={`flex h-28 w-28 items-center justify-center rounded-full border-4 ${recording ? "border-red-500 bg-red-600" : "border-white bg-white/10"}`}
          >
            {recording ? (
              <span className="h-9 w-9 rounded-md bg-white" aria-hidden="true" />
            ) : (
              <svg viewBox="0 0 24 24" className="h-12 w-12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
            )}
          </button>
          <p className="max-w-xs text-sm text-white/75">{recording ? "Tap to stop." : `For when filming is not safe. Tap to record sound only, up to ${SOUND_MAX_SECONDS / 60} minutes; the screen stays dark.`}</p>
          {problem ? <p role="alert" className="font-semibold text-red-300">{problem}</p> : null}
        </div>
      )}
    </div>
  );
}
