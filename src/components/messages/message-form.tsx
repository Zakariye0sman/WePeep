"use client";

// Writing a message. Enter sends it; Shift+Enter makes a new line. A photo, a video or a document (a PDF) can go with
// it, or a voice message recorded here (the owner's list, 15 October 2026: "Voice notes, video"; two minutes at most,
// and the recording stops by itself there): it is uploaded first (and stripped of its hidden details, like any upload),
// and only the people in the conversation can see it or hear it. A place can be shared ("Location": where the phone
// says it is, asked each time, shown in words before it is sent), and in a group a poll asked (the message is its
// question; 17 October 2026, from the owner's list of what other apps have). What was typed is cleared once it has
// been sent. It can answer one earlier message in particular (`replyTo`: "Reply" under a message), which is then shown
// above what is being written, with a way to answer nothing in particular after all.
import { useT } from "@/components/shell/language";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";

import { sendMessageAction, spotNameAction, type ActionResult } from "@/app/actions";
import { useViewer } from "@/components/shell/signed-in";
import { keepMessage } from "@/lib/messages/pending";
import { uploadFile } from "@/components/composer/upload";
import { useTypingSignal } from "@/components/messages/typing";
import { MESSAGE_MAX } from "@/lib/messages/limits";

/** What goes with the message: uploaded already, with a copy on this device to show before it is sent. */
type Attached = { id: string; name: string; kind: "IMAGE" | "VIDEO" | "AUDIO" | "DOCUMENT"; preview: string };
/** A place to share: where the phone said it was, and its name in words (when it could be found). */
type Place = { latitude: number; longitude: number; label: string | null };

/** How long a video or a voice message may be (lib/messages/index.ts, MESSAGE_MEDIA_SECONDS). */
const LONGEST = 120;
const PICKABLE = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime,application/pdf";
/** What the phone records sound in, best first. */
const SOUND_KINDS = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
/** A poll's answers: two to start with, four at most (lib/messages/index.ts). */
const POLL_ANSWERS_MAX = 4;

/** How long a video on this device lasts (null if it cannot be told). */
function lengthOf(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.onloadedmetadata = () => resolve(Number.isFinite(probe.duration) ? probe.duration : null);
    probe.onerror = () => resolve(null);
    probe.src = url;
  });
}
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

type Answered = { id: string; from: string; text: string; cancel: string };

export function MessageForm({ conversationId, to, share, replyTo, group = false, autoFocus = false }: { conversationId?: string; to?: string; share?: { url?: string; title?: string; source?: string; postId?: string }; replyTo?: Answered; group?: boolean; autoFocus?: boolean }) {
  const t = useT();
  const [state, run, pending] = useActionState<ActionResult, FormData>(sendMessageAction, {});
  const viewer = useViewer();
  const [photo, setPhoto] = useState<Attached | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [locating, setLocating] = useState(false);
  /** A poll being asked (a group only): its answers as typed. */
  const [poll, setPoll] = useState<string[] | null>(null);
  /** A voice message being recorded: when it began, and how long it has been going. */
  const [recording, setRecording] = useState<{ seconds: number } | null>(null);
  const recorder = useRef<{ media: MediaRecorder; stream: MediaStream; began: number; tick: ReturnType<typeof setInterval>; kept: boolean } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const sent = useRef(false);
  const typing = useTypingSignal(conversationId);

  useEffect(() => {
    if (!pending && sent.current && !state.error) {
      form.current?.reset();
      setPhoto((current) => {
        if (current) URL.revokeObjectURL(current.preview);
        return null;
      });
      setPlace(null);
      setPoll(null);
    }
    if (!pending) sent.current = false;
  }, [pending, state]);

  async function send(file: Blob, name: string, kind: Attached["kind"]) {
    setUploading(true);
    try {
      const saved = await uploadFile(file, { name });
      setPhoto({ id: saved.id, name, kind: saved.kind === "AUDIO" ? "AUDIO" : saved.kind === "VIDEO" ? "VIDEO" : saved.kind === "DOCUMENT" ? "DOCUMENT" : kind, preview: URL.createObjectURL(file) });
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function choose(file: File) {
    setProblem(null);
    const video = file.type.startsWith("video/");
    const pdf = file.type === "application/pdf";
    if (!video && !pdf && !file.type.startsWith("image/")) return setProblem("A photo, a video or a PDF can be sent in a message.");
    if (video) {
      const url = URL.createObjectURL(file);
      const seconds = await lengthOf(url);
      URL.revokeObjectURL(url);
      if (seconds !== null && seconds > LONGEST + 1) return setProblem("A video in a message can be two minutes long at most.");
    }
    await send(file, file.name, video ? "VIDEO" : pdf ? "DOCUMENT" : "IMAGE");
  }

  /** Where the phone says it is, asked now (the phone asks the person first), with its name in words. */
  function locate() {
    setProblem(null);
    if (!navigator.geolocation) return setProblem(t("This phone cannot tell where it is here."));
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        const named = await spotNameAction(latitude, longitude).catch(() => ({ name: undefined }));
        setPlace({ latitude, longitude, label: named.name ?? null });
        setLocating(false);
      },
      () => {
        setLocating(false);
        setProblem(t("Allow your location for WePeep in your phone's settings, then try again."));
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  }

  /** Records a voice message: until Stop, or two minutes, whichever comes first. */
  async function record() {
    setProblem(null);
    const kind = SOUND_KINDS.find((one) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(one));
    if (!kind || !navigator.mediaDevices?.getUserMedia) return setProblem(t("This phone cannot record a voice message here."));
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return setProblem(t("Allow the microphone for WePeep in your phone's settings, then try again."));
    }
    const media = new MediaRecorder(stream, { mimeType: kind });
    const pieces: Blob[] = [];
    media.ondataavailable = (event) => {
      if (event.data.size) pieces.push(event.data);
    };
    media.onstop = () => {
      const now = recorder.current;
      recorder.current = null;
      stream.getTracks().forEach((track) => track.stop());
      if (now) clearInterval(now.tick);
      setRecording(null);
      if (!now?.kept || pieces.length === 0) return;
      const type = kind.split(";")[0];
      void send(new Blob(pieces, { type }), `voice.${type === "audio/mp4" ? "m4a" : type === "audio/ogg" ? "ogg" : "webm"}`, "AUDIO");
    };
    const began = Date.now();
    const tick = setInterval(() => {
      const seconds = (Date.now() - began) / 1000;
      setRecording({ seconds });
      if (seconds >= LONGEST) stopRecording(true);
    }, 250);
    recorder.current = { media, stream, began, tick, kept: false };
    media.start(1000);
    setRecording({ seconds: 0 });
  }
  function stopRecording(keep: boolean) {
    const now = recorder.current;
    if (!now || now.media.state === "inactive") return;
    now.kept = keep;
    now.media.stop();
  }
  // (leaving the page while recording: the recording is thrown away, and the microphone let go of)
  useEffect(() => () => {
    const now = recorder.current;
    if (now) {
      clearInterval(now.tick);
      now.kept = false;
      if (now.media.state !== "inactive") now.media.stop();
      now.stream.getTracks().forEach((track) => track.stop());
    }
  }, []);

  const busy = uploading || Boolean(recording) || locating;
  return (
    <form
      ref={form}
      action={(data) => {
        // (no connection: words alone are kept on this phone and sent, in order, when there is one, shown meanwhile at
        // the foot of the conversation with a clock: lib/messages/pending.ts. A photo, a voice message, a place or a
        // poll needs the connection there and then.)
        const words = String(data.get("body") ?? "").trim();
        if (navigator.onLine === false && conversationId && viewer && words && !data.get("mediaId") && !data.get("latitude") && !data.get("poll") && !data.get("sharePostId") && !data.get("shareUrl")) {
          keepMessage({ owner: viewer.id, conversationId, body: words, replyToId: String(data.get("replyToId") ?? "") || undefined });
          form.current?.reset();
          return;
        }
        sent.current = true;
        run(data);
      }}
      className="space-y-2"
    >
      {conversationId ? <input type="hidden" name="conversationId" value={conversationId} /> : null}
      {to ? <input type="hidden" name="to" value={to} /> : null}
      {share?.url ? <input type="hidden" name="shareUrl" value={share.url} /> : null}
      {share?.title ? <input type="hidden" name="shareTitle" value={share.title} /> : null}
      {share?.source ? <input type="hidden" name="shareSource" value={share.source} /> : null}
      {share?.postId ? <input type="hidden" name="sharePostId" value={share.postId} /> : null}
      {photo ? <input type="hidden" name="mediaId" value={photo.id} /> : null}
      {replyTo ? (
        <div className="flex items-center gap-3 rounded-2xl bg-surface px-3 py-2 text-sm">
          <input type="hidden" name="replyToId" value={replyTo.id} />
          <span className="min-w-0 flex-1 truncate">
            <span className="font-semibold">Answering {replyTo.from}:</span> {replyTo.text}
          </span>
          <Link href={replyTo.cancel} className="link shrink-0" scroll={false}>{t("Cancel")}</Link>
        </div>
      ) : null}
      {photo ? (
        <div className="flex items-center gap-3 rounded-2xl bg-surface p-2" data-attached={photo.kind}>
          {photo.kind === "AUDIO" ? (
            <audio src={photo.preview} controls className="min-w-0 flex-1" aria-label={t("Your voice message")} />
          ) : photo.kind === "VIDEO" ? (
            <video src={photo.preview} className="h-16 w-16 rounded bg-black object-cover" muted playsInline aria-label={t("Your video")} />
          ) : photo.kind === "DOCUMENT" ? (
            <svg viewBox="0 0 24 24" className="h-10 w-10 shrink-0 text-ink-soft" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M14 3H6v18h12V7z" /><path d="M14 3v4h4M9 13h6M9 17h6" /></svg>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- a preview of the photo on this device
            <img src={photo.preview} alt="" className="h-16 w-16 rounded object-cover" />
          )}
          {photo.kind !== "AUDIO" ? <span className="min-w-0 flex-1 truncate text-sm">{photo.name}</span> : null}
          <button type="button" className="button button-small button-quiet" onClick={() => setPhoto(null)}>{t("Remove")}</button>
        </div>
      ) : null}
      {place ? (
        <div className="flex items-center gap-3 rounded-2xl bg-surface p-2 text-sm" data-place>
          <input type="hidden" name="latitude" value={place.latitude} />
          <input type="hidden" name="longitude" value={place.longitude} />
          {place.label ? <input type="hidden" name="placeLabel" value={place.label} /> : null}
          <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-brand" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z" /><circle cx="12" cy="10" r="2" /></svg>
          <span className="min-w-0 flex-1 truncate">Your location{place.label ? `: ${place.label}` : ""}</span>
          <button type="button" className="button button-small button-quiet" onClick={() => setPlace(null)}>{t("Remove")}</button>
        </div>
      ) : null}
      {poll ? (
        <fieldset className="space-y-2 rounded-2xl bg-surface p-3" data-poll>
          <legend className="sr-only">{t("A poll: the message is its question")}</legend>
          <input type="hidden" name="poll" value="1" />
          {poll.map((answer, at) => (
            <div key={at} className="flex items-center gap-2">
              <label htmlFor={`answer-${at}`} className="sr-only">Answer {at + 1}</label>
              <input id={`answer-${at}`} name="pollOption" className="field" maxLength={80} placeholder={t("Answer {number}", { number: at + 1 })} value={answer} onChange={(event) => setPoll(poll.map((one, index) => (index === at ? event.target.value : one)))} />
              {poll.length > 2 ? <button type="button" className="button button-small button-quiet shrink-0" onClick={() => setPoll(poll.filter((_, index) => index !== at))}>{t("Remove")}</button> : null}
            </div>
          ))}
          <div className="flex gap-4 text-sm">
            {poll.length < POLL_ANSWERS_MAX ? <button type="button" className="button button-small button-quiet" onClick={() => setPoll([...poll, ""])}>{t("Add an answer")}</button> : null}
            <button type="button" className="button button-small button-quiet" onClick={() => setPoll(null)}>{t("No poll")}</button>
          </div>
        </fieldset>
      ) : null}
      {recording ? (
        <div className="flex items-center gap-3 rounded-2xl bg-surface p-2" role="status" aria-label={t("Recording a voice message")}>
          <span className="recording-dot h-2.5 w-2.5 rounded-full bg-red-600" aria-hidden="true" />
          <span className="flex-1 font-mono text-sm tabular-nums">{clock(recording.seconds)}</span>
          <button type="button" className="button button-small button-primary" onClick={() => stopRecording(true)}>{t("Stop")}</button>
          <button type="button" className="button button-small button-quiet" onClick={() => stopRecording(false)}>{t("Cancel")}</button>
        </div>
      ) : null}
      <label htmlFor="message-body" className="sr-only">{poll ? t("The question") : t("Message")}</label>
      <textarea
        id="message-body"
        name="body"
        rows={2}
        maxLength={MESSAGE_MAX}
        required={Boolean(poll) || (!share && !photo && !place)}
        autoFocus={autoFocus}
        placeholder={poll ? t("Ask a question") : share || photo || place ? t("Add a note (optional)") : t("Write a message")}
        className="field"
        onInput={typing}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
      {problem ? <p role="alert" className="error">{problem}</p> : null}
      {state.error ? <p role="alert" className="error">{state.error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="button button-primary" disabled={pending || busy}>{pending ? t("Sending…") : t("Send")}</button>
        <button type="button" className="button" onClick={() => picker.current?.click()} disabled={busy || Boolean(photo) || Boolean(poll)}>
          {uploading ? t("Uploading…") : t("Add a photo, video or PDF")}
        </button>
        <button type="button" className="button" onClick={() => void record()} disabled={busy || Boolean(photo) || Boolean(poll)} aria-label={t("Record a voice message")}>
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
          {t("Voice")}
        </button>
        <button type="button" className="button" onClick={locate} disabled={busy || Boolean(place) || Boolean(poll)} aria-label={t("Share your location")}>
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z" /><circle cx="12" cy="10" r="2" /></svg>
          {locating ? t("Finding…") : t("Location")}
        </button>
        {group ? (
          <button type="button" className="button" onClick={() => setPoll(["", ""])} disabled={busy || Boolean(poll) || Boolean(photo) || Boolean(place)}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 20V10M12 20V4M19 20v-7" /></svg>
            {t("Poll")}
          </button>
        ) : null}
        <input
          ref={picker}
          type="file"
          accept={PICKABLE}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void choose(file);
          }}
        />
      </div>
    </form>
  );
}
