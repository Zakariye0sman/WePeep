"use client";

// The panic button (the owner's spec, 29 October 2026: "Panic button: lock the app, log out or hide recent posts").
// Held for a moment (a stray tap never sets it off), it does what the person chose in Settings, Safety
// (lib/safety/panic.ts): hides their posts of the last day, tells their emergency contacts, signs them out everywhere.
// On this phone it then signs out every account kept here, clears what the phone keeps of them if they chose that
// (PANIC_WIPE_KEY: what waits to be sent, searches, the posts it watched, its saved pages), locks the app if a lock is
// set (components/safety/app-lock.tsx), and opens the front page in place of where they were.
//
// With no connection, what the phone can do alone is still done, and it says what could not be.
import { useT } from "@/components/shell/language";
import { useEffect, useRef, useState } from "react";

import { panicAction, signOutPhoneAction } from "@/app/actions";
import { lockNow } from "@/components/safety/app-lock";
import { buzz } from "@/components/shell/haptics";
import { OUTBOX_DB } from "@/lib/outbox/logic";
import { LOCK_KEY, PANIC_WIPE_KEY, TEXT_SIZE_KEY, THEME_KEY } from "@/lib/site";

const HOLD_MS = 1500;

/**
 * What the phone keeps of the person, cleared: everything this site keeps on it (all of it is WePeop's, whatever it was
 * called when it was kept: the app's name changed on 7 November 2026) but the lock and how the app looks.
 */
export async function wipePhone(): Promise<void> {
  const keep = new Set<string>([LOCK_KEY, PANIC_WIPE_KEY, THEME_KEY, TEXT_SIZE_KEY]);
  try {
    for (const key of Object.keys(localStorage)) if (!keep.has(key)) localStorage.removeItem(key);
    sessionStorage.clear();
  } catch {
    /* nothing kept */
  }
  // (every database it keeps, where the browser can list them; the outbox, where it cannot)
  let databases: string[] = [OUTBOX_DB];
  try {
    if (typeof indexedDB.databases === "function") databases = [...new Set([OUTBOX_DB, ...(await indexedDB.databases()).flatMap((one) => (one.name ? [one.name] : []))])];
  } catch {
    /* not listed */
  }
  await Promise.all(
    databases.map(
      (name) =>
        new Promise<void>((done) => {
          try {
            const request = indexedDB.deleteDatabase(name);
            request.onsuccess = request.onerror = request.onblocked = () => done();
          } catch {
            done();
          }
        }),
    ),
  );
  try {
    for (const name of await caches.keys()) await caches.delete(name);
  } catch {
    /* no saved pages */
  }
}

/** Whether this phone clears itself too when the panic button is used (Settings, Safety). */
export function PanicWipeChoice() {
  const t = useT();
  const [on, setOn] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the choice is kept on this phone: read once after mounting
      setOn(localStorage.getItem(PANIC_WIPE_KEY) === "on");
    } catch {
      /* not kept */
    }
  }, []);
  return (
    <label className="flex items-center gap-3 py-1.5">
      <input
        type="checkbox"
        checked={on}
        onChange={(event) => {
          setOn(event.target.checked);
          try {
            if (event.target.checked) localStorage.setItem(PANIC_WIPE_KEY, "on");
            else localStorage.removeItem(PANIC_WIPE_KEY);
          } catch {
            /* not kept */
          }
        }}
        className="h-5 w-5 shrink-0 accent-[var(--brand)]"
      />
      <span>{t("Also clear WePeop's data on this phone: drafts waiting to be sent, searches, the posts it watched. Nothing outside WePeop is touched.")}</span>
    </label>
  );
}

export function PanicButton({ does }: { does: string }) {
  const t = useT();
  const [held, setHeld] = useState(false);
  const [working, setWorking] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  function start() {
    if (working || timer.current) return;
    setHeld(true);
    setSaid(null);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setHeld(false);
      void go();
    }, HOLD_MS);
  }

  function stop() {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    setHeld(false);
  }

  async function go() {
    setWorking(true);
    buzz("firm");
    let done: Awaited<ReturnType<typeof panicAction>> | null = null;
    try {
      done = await panicAction();
    } catch {
      done = null;
    }
    let wipe = false;
    try {
      wipe = localStorage.getItem(PANIC_WIPE_KEY) === "on";
    } catch {
      /* not kept */
    }
    if (wipe) await wipePhone();
    if (!done || "error" in done) {
      lockNow();
      setWorking(false);
      setSaid(done && "error" in done ? done.error : t("WePeop could not be reached, so your posts are not hidden yet. Try again when there is a connection."));
      return;
    }
    if (done.signedOut) await signOutPhoneAction().catch(() => undefined);
    lockNow();
    window.location.replace("/");
  }

  return (
    <div data-panic>
      <button
        type="button"
        disabled={working}
        onPointerDown={start}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onKeyDown={(event) => {
          if ((event.key === "Enter" || event.key === " ") && !event.repeat) {
            event.preventDefault();
            start();
          }
        }}
        onKeyUp={(event) => {
          if (event.key === "Enter" || event.key === " ") stop();
        }}
        onContextMenu={(event) => event.preventDefault()}
        aria-describedby="panic-does"
        className="relative w-full touch-none select-none overflow-hidden rounded-lg border-2 border-[color:var(--breaking)] px-4 py-3 text-center font-semibold text-[color:var(--danger)]"
      >
        <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-[color:var(--breaking)] opacity-25" style={{ width: held ? "100%" : "0%", transition: held ? `width ${HOLD_MS}ms linear` : "none" }} />
        <span className="relative">{working ? t("Doing it…") : held ? t("Keep holding…") : t("Panic button: hold it")}</span>
      </button>
      <p id="panic-does" className="hint mt-1">{does}</p>
      {said ? <p role="alert" className="error mt-1">{said}</p> : null}
    </div>
  );
}
