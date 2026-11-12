"use client";

// Wellbeing, on this device only (the owner's spec, 29 October 2026: "Screen time limits and break reminders"; "Suggest
// a break after a lot of distressing news"). Nothing of it reaches WePeep: the person's choices and today's time in
// the app are kept on the phone (WELLBEING_KEY, WELLBEING_TODAY_KEY), and the time counts only while the app is on the
// screen.
//
// - A daily limit: once today's time reaches it, a note says so (it can be closed for the day). It is a reminder, never
//   a lock: news can matter, and the person decides.
// - Break reminders: after so many minutes in one go (a pause of five minutes starts a new one).
// - After a lot of hard news (minutes with a covered upsetting picture on the screen, or a serious event's page): a
//   check-in, once a day, offering Calm mode (components/settings/calm.tsx).
import { useT } from "@/components/shell/language";
import { Peeper } from "@/components/peeper/peeper";
import { useEffect, useState } from "react";

import { calmOn, setCalm } from "@/components/settings/calm";
import { WELLBEING_KEY, WELLBEING_TODAY_KEY } from "@/lib/site";

export type WellbeingChoices = { limit: number | null; breakEvery: number | null; checkIn: boolean };
type Today = { day: string; seconds: number; heavy: number; run: number; lastAt: number; said: string[] };

export const DAILY_LIMITS = [30, 60, 90, 120, 180] as const;
export const BREAK_EVERY = [15, 30, 45, 60] as const;
/** Minutes of hard news in a day before the check-in. */
export const HEAVY_MINUTES = 15;
const TICK_MS = 15_000;
/** A pause this long and the next minutes count as a new run (for break reminders). */
const NEW_RUN_MS = 5 * 60_000;

const DEFAULTS: WellbeingChoices = { limit: null, breakEvery: null, checkIn: true };

export function wellbeingChoices(): WellbeingChoices {
  try {
    const raw = localStorage.getItem(WELLBEING_KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<WellbeingChoices>) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

const dayOf = (now: Date) => `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

/** Today's counts, begun again on a new day. */
function today(now = new Date()): Today {
  const fresh: Today = { day: dayOf(now), seconds: 0, heavy: 0, run: 0, lastAt: 0, said: [] };
  try {
    const raw = localStorage.getItem(WELLBEING_TODAY_KEY);
    const kept = raw ? (JSON.parse(raw) as Today) : null;
    return kept && kept.day === fresh.day ? { ...fresh, ...kept } : fresh;
  } catch {
    return fresh;
  }
}

function keep(counts: Today): void {
  try {
    localStorage.setItem(WELLBEING_TODAY_KEY, JSON.stringify(counts));
  } catch {
    /* not kept */
  }
}

/** What to say now, if anything (each once a day; a break reminder once a run). Pure, for the tests. */
export function dueNote(choices: WellbeingChoices, counts: Pick<Today, "seconds" | "heavy" | "run" | "said">, calm: boolean): { key: string; words: string } | null {
  const minutes = Math.floor(counts.seconds / 60);
  if (choices.limit && minutes >= choices.limit && !counts.said.includes("limit")) return { key: "limit", words: `You have spent ${minutes} minutes on WePeep today: the limit you set.` };
  if (choices.checkIn && !calm && counts.heavy >= HEAVY_MINUTES * 60 && !counts.said.includes("heavy")) return { key: "heavy", words: "You've been following hard news for a while. Take a break? Or switch on Calm mode: summaries, no autoplay, upsetting pictures covered." };
  // (once for each whole interval of the run: a new run forgets them, see tick)
  const runMinutes = Math.floor(counts.run / 60);
  const key = choices.breakEvery ? `break-${Math.floor(runMinutes / choices.breakEvery)}` : "";
  if (choices.breakEvery && runMinutes >= choices.breakEvery && !counts.said.includes(key)) return { key, words: `You have been here ${runMinutes} minutes. Time for a break?` };
  return null;
}

/** In the app's frame (app/layout.tsx): counts the time, and says what is due. */
export function Wellbeing() {
  const [note, setNote] = useState<{ key: string; words: string } | null>(null);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== "visible" || document.documentElement.dataset.locked === "1") return;
      const now = Date.now();
      const counts = today(new Date(now));
      const seconds = TICK_MS / 1000;
      if (counts.lastAt && now - counts.lastAt > NEW_RUN_MS) {
        counts.run = 0;
        counts.said = counts.said.filter((key) => !key.startsWith("break-"));
      } else counts.run += seconds;
      counts.seconds += seconds;
      if (document.querySelector("[data-covered], [data-heavy]")) counts.heavy += seconds;
      counts.lastAt = now;
      keep(counts);
      const due = dueNote(wellbeingChoices(), counts, calmOn());
      if (due) setNote((shown) => shown ?? due);
    };
    const timer = window.setInterval(tick, TICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  if (!note) return null;
  const close = (calm = false) => {
    const counts = today();
    keep({ ...counts, said: [...counts.said, note.key] });
    if (calm) setCalm(true);
    setNote(null);
  };
  return (
    <div role="status" data-wellbeing className="fixed inset-x-3 bottom-24 z-50 mx-auto flex max-w-md flex-col gap-3 rounded-xl border border-rule-strong bg-raised p-4 shadow-lg app:bottom-28">
      {/* (Peeper: gentle for a break, sleepy for the day's limit; the owner, 12 November 2026) */}
      <Peeper mood={note.key === "limit" ? "sleepy" : "gentle"} size={72} peek />
      <p>{note.words}</p>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {note.key === "heavy" ? <button type="button" className="button button-small button-primary" onClick={() => close(true)}>Switch on Calm mode</button> : null}
        <button type="button" className="button button-small" onClick={() => close()}>{note.key === "limit" ? "Close for today" : "OK"}</button>
      </div>
    </div>
  );
}

/** Settings, "Wellbeing": the choices, kept on this device. */
export function WellbeingSettings() {
  const t = useT();
  const [{ choices, minutes }, setKept] = useState({ choices: DEFAULTS, minutes: 0 });
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- kept on this device only: read once after mounting
    setKept({ choices: wellbeingChoices(), minutes: Math.floor(today().seconds / 60) });
  }, []);
  const change = (next: WellbeingChoices) => {
    setKept({ choices: next, minutes });
    try {
      localStorage.setItem(WELLBEING_KEY, JSON.stringify(next));
    } catch {
      /* not kept */
    }
  };
  const number = (value: string) => (value ? Number(value) : null);
  return (
    <div className="space-y-3" data-wellbeing-settings>
      <p className="text-sm">{t("Today on this phone: {time}.", { time: minutes < 1 ? t("under a minute") : minutes === 1 ? t("1 minute") : t("{minutes} minutes", { minutes }) })}</p>
      <label className="flex items-center justify-between gap-3">
        <span>{t("A daily limit")}</span>
        <select value={choices.limit ?? ""} onChange={(event) => change({ ...choices, limit: number(event.target.value) })} className="field w-auto py-1">
          <option value="">{t("None")}</option>
          {DAILY_LIMITS.map((value) => <option key={value} value={value}>{value < 60 ? t("{minutes} minutes", { minutes: value }) : value === 60 ? t("1 hour") : t("{hours} hours", { hours: value / 60 })}</option>)}
        </select>
      </label>
      <label className="flex items-center justify-between gap-3">
        <span>{t("Remind me to take a break")}</span>
        <select value={choices.breakEvery ?? ""} onChange={(event) => change({ ...choices, breakEvery: number(event.target.value) })} className="field w-auto py-1">
          <option value="">{t("Never")}</option>
          {BREAK_EVERY.map((value) => <option key={value} value={value}>{t("Every {minutes} minutes", { minutes: value })}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-3 py-2">
        <input type="checkbox" checked={choices.checkIn} onChange={(event) => change({ ...choices, checkIn: event.target.checked })} className="h-5 w-5 shrink-0 accent-[var(--brand)]" />
        <span>{t("After a lot of hard news, ask how I am and offer Calm mode")}</span>
      </label>
      <p className="hint">{t("Kept on this phone only: WePeep never sees how long you spend here. A limit is a reminder, not a lock.")}</p>
    </div>
  );
}
