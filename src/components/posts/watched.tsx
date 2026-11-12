"use client";

// The posts this phone watched, kept on this phone and nowhere else, and the changes to them it found (why:
// lib/posts/changes.ts). A post opened or a clip played for two seconds is noted (components/posts/count-view.tsx, the
// clips). Now and then, the phone asks the site for the latest posts corrected, disputed or rated false, the same list
// for everyone, and says so when one is a post it watched: a line at the foot of the screen, and a list at the top of
// Notifications. Storage that is full, blocked or private simply keeps nothing.
import { useT } from "@/components/shell/language";
import Link from "next/link";
import { useEffect, useState } from "react";

import { toast } from "@/components/shell/toasts";
import { changeKey, changeWords, changesToTell, keptWatched, type Change } from "@/lib/posts/changes";
import { EmptyState } from "@/components/shell/empty-state";

const WATCHED_KEY = "wepeop.watched";
const CHECKED_KEY = "wepeop.watched.checked";
const FOUND_KEY = "wepeop.watched.changes";
/** What each was called, for the phone's own watch history (Saved, "Watched on this phone"). */
const TITLES_KEY = "wepeop.watched.titles";
/** The list is asked for again at most this often. */
const CHECK_EVERY_MS = 30 * 60_000;
/** The most changes kept to show. */
const FOUND_MOST = 50;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* nothing is kept */
  }
}

/** Notes that this phone watched a post. */
export function noteWatched(postId: string, title?: string, now = Date.now()): void {
  const watched = read<Record<string, number>>(WATCHED_KEY, {});
  watched[postId] = now;
  const kept = keptWatched(watched, now);
  write(WATCHED_KEY, kept);
  const titles = read<Record<string, string>>(TITLES_KEY, {});
  if (title) titles[postId] = title.slice(0, 120);
  write(TITLES_KEY, Object.fromEntries(Object.entries(titles).filter(([id]) => id in kept)));
}

/** Watch history (the spec: "Watch history"): what this phone watched, the latest first. Nothing of it is on the site. */
export function WatchHistory() {
  const t = useT();
  const [rows, setRows] = useState<{ id: string; title: string; at: number }[] | null>(null);
  useEffect(() => {
    const titles = read<Record<string, string>>(TITLES_KEY, {});
    // eslint-disable-next-line react-hooks/set-state-in-effect -- kept on this phone only: read once after mounting
    setRows(Object.entries(keptWatched(read<Record<string, number>>(WATCHED_KEY, {}), Date.now())).map(([id, at]) => ({ id, at, title: titles[id] ?? "A post" })));
  }, []);
  if (rows === null) return null;
  if (rows.length === 0) return <EmptyState icon="eye" peeper="curious">{t("Nothing yet. Posts you open and clips you watch are listed here, on this phone only.")}</EmptyState>;
  return (
    <>
      <ul className="card mt-3 divide-y divide-rule" data-watch-history>
        {rows.map((row) => (
          <li key={row.id} className="p-3">
            <Link href={`/post/${row.id}`} className="font-semibold hover:underline">{row.title}</Link>
            <span className="block text-sm text-ink-soft" suppressHydrationWarning>{new Date(row.at).toLocaleString()}</span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="button button-small mt-3"
        onClick={() => {
          write(WATCHED_KEY, {});
          write(TITLES_KEY, {});
          setRows([]);
        }}
      >
        {t("Clear it")}
      </button>
    </>
  );
}

/** Whether this phone opened a post (the spec: "Read before sharing"): asked on this phone, never sent. */
export function watchedHere(postId: string): boolean {
  return postId in read<Record<string, number>>(WATCHED_KEY, {});
}

/** The changes found to posts this phone watched, the latest first. */
const found = (): Change[] => read<Change[]>(FOUND_KEY, []);

/** Asks for the latest changes (unless it was asked lately) and keeps those to posts this phone watched: the new ones. */
async function check(now = Date.now()): Promise<Change[]> {
  const checked = read<number>(CHECKED_KEY, 0);
  if (now - checked < CHECK_EVERY_MS) return [];
  const watched = keptWatched(read<Record<string, number>>(WATCHED_KEY, {}), now);
  const times = Object.values(watched);
  if (times.length === 0) {
    write(CHECKED_KEY, now);
    return [];
  }
  const since = checked || Math.min(...times);
  const answer = await fetch(`/api/corrections?since=${encodeURIComponent(new Date(since).toISOString())}`, { cache: "no-store" });
  if (!answer.ok) return [];
  const list = (await answer.json()) as { now: string; changes: Change[] };
  const before = found();
  const fresh = changesToTell(list.changes, watched, new Set(before.map(changeKey)));
  write(FOUND_KEY, [...fresh, ...before].slice(0, FOUND_MOST));
  write(CHECKED_KEY, Date.parse(list.now) || now);
  return fresh;
}

/** In the app's frame: checks when the app is opened or comes back, and says what it found. */
export function WatchedChanges() {
  useEffect(() => {
    let live = true;
    const look = () => {
      if (document.visibilityState !== "visible") return;
      void check()
        .then((fresh) => {
          if (!live || fresh.length === 0) return;
          const [one] = fresh;
          toast(
            fresh.length === 1
              ? { text: `A post you watched ${changeWords(one)}`, link: { href: `/post/${one.postId}#context`, label: "See it" }, long: true }
              : { text: `${fresh.length} posts you watched have changed`, link: { href: "/notifications#watched", label: "See them" }, long: true },
          );
        })
        .catch(() => undefined);
    };
    // (once the page has settled, then whenever the app comes back to the screen)
    const first = setTimeout(look, 4_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      live = false;
      clearTimeout(first);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);
  return null;
}

/** At the top of Notifications: the posts this phone watched that changed since (nothing when there are none). */
export function WatchedList() {
  const t = useT();
  const [changes, setChanges] = useState<Change[]>([]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- kept on this phone only (the server cannot know it): read once after mounting
    setChanges(found());
  }, []);
  if (changes.length === 0) return null;
  return (
    <section id="watched" aria-labelledby="watched-title" className="mt-4 scroll-mt-20 rounded-2xl bg-surface p-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="watched-title" className="font-semibold">{t("Posts you watched that changed")}</h2>
        <button type="button" className="button button-small button-quiet" onClick={() => { write(FOUND_KEY, []); setChanges([]); }}>{t("Clear")}</button>
      </div>
      <p className="hint mt-1">{t("Kept on this phone only: WePeep does not keep what you watch.")}</p>
      <ul className="mt-2 space-y-2">
        {changes.map((change) => (
          <li key={changeKey(change)} className="text-sm">
            <Link href={`/post/${change.postId}#context`} className="link font-semibold">{change.title}</Link> {changeWords(change)}.
          </li>
        ))}
      </ul>
    </section>
  );
}
