"use client";

// A short line at the foot of the screen after something is done, with "Undo" where it can be taken back (removed from
// Saved posts, stopped following someone, muted someone): what people know from other apps, so that a slip of the
// finger costs nothing. One at a time; it goes by itself after a few seconds, or with Undo. Said to screen readers too.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

/** Show a line, from anywhere (`toast(...)`). */
const TOAST = "prosophic:toast";
const SHOWN_MS = 5000;
/** A line with somewhere to go (`link`) that is worth the time to read: shown for longer. */
const LONG_MS = 12_000;

export type ToastNote = {
  text: string;
  /** Takes it back. Its line says so once done, or that it could not be. */
  undo?: () => Promise<unknown> | unknown;
  /** Where to go to see more ("See it"). */
  link?: { href: string; label: string };
  /** Shown for longer (a correction to a post watched: components/posts/watched.tsx). */
  long?: boolean;
};

export function toast(note: ToastNote): void {
  window.dispatchEvent(new CustomEvent<ToastNote>(TOAST, { detail: note }));
}

type Shown = ToastNote & { key: number };

export function Toasts() {
  const [shown, setShown] = useState<Shown | null>(null);
  const [undoing, setUndoing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const made = useRef(0);

  useEffect(() => {
    const heard = (event: Event) => {
      const note = (event as CustomEvent<ToastNote>).detail;
      if (!note?.text) return;
      made.current += 1;
      setUndoing(false);
      setShown({ ...note, key: made.current });
    };
    window.addEventListener(TOAST, heard);
    return () => window.removeEventListener(TOAST, heard);
  }, []);

  // each line goes by itself after a while (a new one starts the wait again)
  useEffect(() => {
    clearTimeout(timer.current);
    if (shown) timer.current = setTimeout(() => setShown(null), shown.long ? LONG_MS : SHOWN_MS);
    return () => clearTimeout(timer.current);
  }, [shown]);

  async function undo() {
    if (!shown?.undo || undoing) return;
    setUndoing(true);
    clearTimeout(timer.current);
    try {
      await shown.undo();
      setShown(null);
    } catch {
      setShown({ text: "That could not be undone just now.", key: (made.current += 1) });
    } finally {
      setUndoing(false);
    }
  }

  return (
    // (above the app's tabs; in a browser, at the foot of the window)
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex justify-center px-4 app:bottom-[calc(env(safe-area-inset-bottom)+4.75rem)]" role="status" aria-live="polite">
      {shown ? (
        <div key={shown.key} className="toast pointer-events-auto flex max-w-md items-center gap-4 rounded-xl bg-ink px-4 py-3 text-sm text-paper shadow-lg" data-toast>
          <span className="min-w-0 flex-1">{shown.text}</span>
          {shown.undo ? (
            <button type="button" className="-my-2 -mr-2 shrink-0 rounded-lg px-2 py-2 font-semibold text-paper underline underline-offset-2 disabled:opacity-60" onClick={() => void undo()} disabled={undoing}>
              Undo
            </button>
          ) : null}
          {shown.link ? (
            <Link href={shown.link.href} className="-my-2 -mr-2 shrink-0 rounded-lg px-2 py-2 font-semibold text-paper underline underline-offset-2" onClick={() => setShown(null)}>
              {shown.link.label}
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
