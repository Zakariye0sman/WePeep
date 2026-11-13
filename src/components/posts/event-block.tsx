"use client";

// An event in a post (lib/posts/events.ts): when (in the reader's own time), where, how many are going and interested, and,
// in the app, Going and Interested (pressed again, taken back); "Add to calendar", and "Directions" in the phone's own maps
// app (the owner, 5 November 2026, as Facebook's events and Nextdoor have it), or, on a computer, "Show on the map": WePeep's
// own (the owner, 12 November 2026: no other map, ever). Over, it says so. Who answered what is never shown.
import { useT } from "@/components/shell/language";
import { useEffect, useState, useSyncExternalStore } from "react";

import { buzz } from "@/components/shell/haptics";
import { inTheApp, signInFor } from "@/components/clips/heart-burst";
import { useViewer } from "@/components/shell/signed-in";
import { whenWords, type EventView } from "@/lib/posts/event-rules";

export type CardEvent = { id: string; startsAt: Date | string; endsAt: Date | string | null; place: string };

export function EventBlock({ event }: { event: CardEvent }) {
  const t = useT();
  const viewer = useViewer();
  const [view, setView] = useState<EventView | null>(null);
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    // (the time in the reader's own zone and words: worked out here, not on the server)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the reader's own clock and language are known only in the browser
    setWhen(whenWords(event.startsAt, event.endsAt));
    let live = true;
    fetch(`/api/events/${encodeURIComponent(event.id)}`, { cache: "no-store" })
      .then((answer) => (answer.ok ? (answer.json() as Promise<EventView>) : null))
      .then((fresh) => live && fresh && setView(fresh))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [event.id, event.startsAt, event.endsAt]);

  async function answer(said: "going" | "interested") {
    if (!viewer) return window.location.assign(signInFor());
    if (busy || !view) return;
    setBusy(true);
    setProblem(null);
    try {
      const sent = await fetch(`/api/events/${encodeURIComponent(event.id)}/answer`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answer: view.mine === said ? "none" : said }) });
      const fresh = (await sent.json().catch(() => null)) as (EventView & { error?: string }) | null;
      if (!sent.ok || !fresh || fresh.error) throw new Error(fresh?.error ?? t("That could not be saved just now. Please try again."));
      buzz("tap");
      setView(fresh);
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const over = view?.over ?? false;
  const agent = useSyncExternalStore(never, () => navigator.userAgent, () => "");
  const phone = PHONE.test(agent);
  return (
    <div className="mt-3 rounded-2xl bg-surface p-3" data-event={event.id}>
      <p className="flex items-start gap-2 font-semibold">
        <svg viewBox="0 0 24 24" className="mt-1 h-5 w-5 shrink-0 text-brand-ink" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
        <time dateTime={new Date(event.startsAt).toISOString()}>{when || "\u00a0"}</time>
        {over ? <span className="ml-auto rounded-full bg-surface px-2 py-1 text-xs text-ink-soft">{t("Over")}</span> : null}
      </p>
      <p className="mt-1 text-sm text-ink-soft">{event.place}</p>
      <p className="mt-2 text-sm">{view ? t("{going} going · {interested} interested", { going: view.going, interested: view.interested }) : "\u00a0"}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {!over ? (
          <span className="contents" data-acts>
            <button type="button" className="button button-small" aria-pressed={view?.mine === "going"} disabled={busy || !view || !inTheAppSafe()} onClick={() => void answer("going")}>{t("Going")}</button>
            <button type="button" className="button button-small" aria-pressed={view?.mine === "interested"} disabled={busy || !view || !inTheAppSafe()} onClick={() => void answer("interested")}>{t("Interested")}</button>
          </span>
        ) : null}
        <a href={`/api/events/${encodeURIComponent(event.id)}/ics`} className="button button-small button-quiet">{t("Add to calendar")}</a>
        {!over ? (
          phone ? (
            <a href={directionsTo(event.place, agent)} target="_blank" rel="noopener noreferrer" className="button button-small button-quiet" data-directions>{t("Directions")}</a>
          ) : (
            <a href={`/discover?gathering=${encodeURIComponent(event.id)}`} className="button button-small button-quiet" data-directions>{t("Show on the map")}</a>
          )
        ) : null}
      </div>
      {problem ? <p role="alert" className="error mt-2 text-sm">{problem}</p> : null}
    </div>
  );
}

const never = () => () => {};
/** A phone, which has a maps app of its own to give directions. */
const PHONE = /iPhone|iPad|iPod|Android/;
/**
 * The way to the place in the phone's own maps app: Apple Maps on an iPhone, whichever maps app Android was told to use.
 * Only the place's name goes, as written in the post, and only when it is pressed. (Anywhere else, WePeep's own map.)
 */
function directionsTo(place: string, agent: string): string {
  const asked = encodeURIComponent(place);
  if (/iPhone|iPad|iPod/.test(agent)) return `https://maps.apple.com/?q=${asked}`;
  return `geo:0,0?q=${asked}`;
}

/** (answering is the app's: on the website the buttons are put away by data-acts; here only a guard) */
function inTheAppSafe(): boolean {
  return typeof document === "undefined" || inTheApp();
}
