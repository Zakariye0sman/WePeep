// What was tapped with no connection, kept on this phone until it can be sent (the owner, 7 November 2026: "Queue likes,
// comments, 'I saw this too' and follows offline, keeping the time they were tapped"): a like, an "I saw this too", a
// follow. Each says what the person wants it to be (liked or not, said or not, followed or not), so the latest tap on a
// thing is the one kept, and sending it twice changes nothing; with the time it was tapped, which the site keeps
// (app/api/taps/route.ts). Comments are posts, and wait in the outbox (lib/outbox) with the rest of what is written.
// Kept in the browser's storage (TAPS_KEY), with the person's id: only their own session sends them. Browser only.
import { TAPS_KEY } from "@/lib/site";

export type TapKind = "like" | "saw" | "follow";
export type Tap = {
  id: string;
  owner: string;
  kind: TapKind;
  /** A post's id (a like, an "I saw this too"), or a person's, a place's or a hashtag's (a follow: `follows` says which). */
  target: string;
  want: boolean;
  tappedAt: string;
  /** "I saw this too": how far from the report's place they were, as the phone worked it out (never where). */
  distance?: number | null;
  follows?: "user" | "place" | "tag";
  state: "waiting" | "failed";
  problem?: string;
};

export const TAPS_CHANGED = "wepeop:taps-changed";

export function allTaps(): Tap[] {
  try {
    return JSON.parse(localStorage.getItem(TAPS_KEY) ?? "[]") as Tap[];
  } catch {
    return [];
  }
}

function keepTaps(taps: Tap[]) {
  try {
    if (taps.length) localStorage.setItem(TAPS_KEY, JSON.stringify(taps));
    else localStorage.removeItem(TAPS_KEY);
  } catch {
    /* storage refused: the tap is lost, as it would have been */
  }
  window.dispatchEvent(new Event(TAPS_CHANGED));
}

const newId = () => (typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** Keeps a tap to send later; a later one on the same thing takes the place of an earlier. Sends at once if it can. */
export function queueTap(tap: Omit<Tap, "id" | "state" | "tappedAt" | "problem">): void {
  const others = allTaps().filter((one) => !(one.owner === tap.owner && one.kind === tap.kind && one.target === tap.target));
  keepTaps([...others, { ...tap, id: newId(), state: "waiting", tappedAt: new Date().toISOString() }]);
  void sendTaps(tap.owner);
}

/** The tap waiting (or failed) on this thing, if there is one. */
export function tapOn(kind: TapKind, target: string): Tap | undefined {
  return allTaps().find((one) => one.kind === kind && one.target === target);
}

/** Told when the taps change: here, or in another tab. */
export function onTapsChange(changed: () => void): () => void {
  const fromStorage = (event: StorageEvent) => event.key === TAPS_KEY && changed();
  window.addEventListener(TAPS_CHANGED, changed);
  window.addEventListener("storage", fromStorage);
  return () => {
    window.removeEventListener(TAPS_CHANGED, changed);
    window.removeEventListener("storage", fromStorage);
  };
}

let sending = false;

/**
 * Sends this person's waiting taps: when there is a connection, as the app opens, as it comes back, and now and then
 * (components/composer/outbox.tsx OutboxRunner). What the site did is taken off; what it would not do is marked failed,
 * with why; what could not be tried (no connection, the site down, too many at once) waits for the next time.
 */
export async function sendTaps(owner: string): Promise<void> {
  if (sending || navigator.onLine === false) return;
  const mine = allTaps().filter((one) => one.owner === owner && one.state === "waiting");
  if (!mine.length) return;
  sending = true;
  try {
    const answer = await fetch("/api/taps", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ taps: mine.map(({ id, kind, target, want, tappedAt, distance, follows }) => ({ id, kind, target, want, tappedAt, distance, follows })) }),
    });
    if (!answer.ok) return;
    const { results } = (await answer.json()) as { results: { id: string; ok: boolean; retry?: boolean; error?: string }[] };
    const told = new Map(results.map((result) => [result.id, result]));
    keepTaps(
      allTaps().flatMap((one) => {
        const result = told.get(one.id);
        if (!result) return [one];
        if (result.ok) return [];
        if (result.retry) return [one];
        return [{ ...one, state: "failed" as const, problem: result.error ?? "That could not be done." }];
      }),
    );
  } catch {
    /* no connection after all: kept for the next time */
  } finally {
    sending = false;
  }
}

/** A failed tap tried again ("Tap to retry"). */
export function retryTap(id: string): void {
  const tap = allTaps().find((one) => one.id === id);
  keepTaps(allTaps().map((one) => (one.id === id ? { ...one, state: "waiting" as const, problem: undefined } : one)));
  if (tap) void sendTaps(tap.owner);
}

/** How many of this person's taps have not been sent. */
export const unsentTaps = (owner: string): number => allTaps().filter((one) => one.owner === owner).length;
