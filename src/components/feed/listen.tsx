"use client";

// Listen mode (the owner's spec, 29 October 2026: "Listen mode: play reports and summaries as audio, like a news
// podcast"): the reports on the screen, read aloud one after another by the phone's own voice (the browser's speech
// synthesis: nothing is sent anywhere, and nothing costs anything). Each says its label first, then what and where, its
// headline and the start of what it says. The one being read is brought into view. Pause, next, and stop.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useT } from "@/components/shell/language";

export type Listenable = { id: string; words: string };

const never = () => () => {};
const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";

export function ListenButton({ items }: { items: Listenable[] }) {
  const t = useT();
  const supported = useSyncExternalStore(never, canSpeak, () => false);
  const [at, setAt] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  /** Each start of reading has its own number: the end of one stopped or skipped does not start the next. */
  const reading = useRef(0);

  useEffect(() => () => {
    reading.current += 1;
    if (canSpeak()) window.speechSynthesis.cancel();
  }, []);

  function read(from: number) {
    const voice = window.speechSynthesis;
    const turn = (reading.current += 1);
    voice.cancel();
    document.querySelectorAll("[data-listening]").forEach((card) => card.removeAttribute("data-listening"));
    if (from >= items.length) {
      setAt(null);
      return;
    }
    const item = items[from];
    const card = document.querySelector(`[data-seen="${item.id}"]`);
    card?.setAttribute("data-listening", "");
    card?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    const said = new SpeechSynthesisUtterance(item.words);
    said.lang = document.documentElement.lang || "en";
    said.rate = 1;
    said.onend = () => {
      if (reading.current === turn) read(from + 1);
    };
    voice.speak(said);
    setAt(from);
    setPaused(false);
  }

  function stop() {
    reading.current += 1;
    window.speechSynthesis.cancel();
    document.querySelectorAll("[data-listening]").forEach((card) => card.removeAttribute("data-listening"));
    setAt(null);
    setPaused(false);
  }

  if (!supported || items.length === 0) return null;
  if (at === null) {
    return (
      <button type="button" className="button button-small shrink-0" onClick={() => read(0)} title="Listen: the reports here, read aloud">
        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 15v-3a8 8 0 0 1 16 0v3M4 15a2 2 0 0 1 2-2h1v7H6a2 2 0 0 1-2-2zM20 15a2 2 0 0 0-2-2h-1v7h1a2 2 0 0 0 2-2z" />
        </svg>
        {t("Listen")}
      </button>
    );
  }
  return (
    // (above the app's tabs, as the toasts are)
    <div className="fixed inset-x-0 bottom-4 z-[55] flex justify-center px-4 app:bottom-[calc(env(safe-area-inset-bottom)+4.75rem)]" role="region" aria-label="Listening">
      <div className="flex w-full max-w-md items-center gap-2 rounded-xl bg-ink px-3 py-2 text-sm text-paper shadow-lg">
        <span className="min-w-0 flex-1 truncate" aria-live="polite">Report {at + 1} of {items.length}</span>
        <button
          type="button"
          className="rounded-lg px-2 py-1.5 font-semibold underline-offset-2 hover:underline"
          onClick={() => {
            if (paused) window.speechSynthesis.resume();
            else window.speechSynthesis.pause();
            setPaused(!paused);
          }}
        >
          {paused ? "Go on" : "Pause"}
        </button>
        <button type="button" className="rounded-lg px-2 py-1.5 font-semibold underline-offset-2 hover:underline" onClick={() => read(at + 1)}>Next</button>
        <button type="button" className="rounded-lg px-2 py-1.5 font-semibold underline-offset-2 hover:underline" onClick={stop}>Stop</button>
      </div>
    </div>
  );
}
