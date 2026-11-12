"use client";

// The app lock (the owner's spec, 29 October 2026: "App lock with Face ID, fingerprint or passcode"). Kept on this
// phone only (LOCK_KEY): a passcode, never stored as itself (a salted PBKDF2 hash of it), and, if the person wants, the
// phone's own fingerprint or face check, through a passkey made on this phone for the purpose (WebAuthn, a platform
// authenticator with the person checked by the phone: nothing leaves the phone). It locks when the app is opened, and
// after LOCK_AFTER_MS away from it; the panic button locks it at once (components/safety/panic-button.tsx).
//
// Before the page is drawn (lib/site/index.ts, LOCK_BOOT) the page is marked locked, so nothing shows until it is
// unlocked (globals.css, html[data-locked]). It keeps what is on the screen from someone who picks the phone up; it is
// not a vault: the phone's own lock is the real one, and the Safety settings say so.
//
// Forgot the passcode? "Sign out of this phone" ends every account on it and takes the lock away.
import { useT } from "@/components/shell/language";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { signOutPhoneAction } from "@/app/actions";
import { LOCK_AFTER_MS, LOCK_KEY, LOCK_TRIES_KEY, UNLOCKED_KEY } from "@/lib/site";

const ITERATIONS = 150_000;
/** Half a minute after this many wrong tries, twice as long after each one more, to a quarter of an hour. */
const FREE_TRIES = 5;
const LONGEST_WAIT_MS = 15 * 60_000;

type Kept = { salt: string; hash: string; credential?: string };

const bytes = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
const text64 = (data: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(data instanceof Uint8Array ? data : new Uint8Array(data))));

function kept(): Kept | null {
  try {
    const raw = localStorage.getItem(LOCK_KEY);
    return raw ? (JSON.parse(raw) as Kept) : null;
  } catch {
    return null;
  }
}

async function hashOf(passcode: string, salt: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(passcode), "PBKDF2", false, ["deriveBits"]);
  return text64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: ITERATIONS }, key, 256));
}

/** Locks the app now (if a lock is set), as the panic button does. */
export function lockNow(): void {
  if (!kept()) return;
  try {
    sessionStorage.removeItem(UNLOCKED_KEY);
  } catch {
    /* nothing kept */
  }
  document.documentElement.dataset.locked = "1";
}

/** When the app was last unlocked or left, for this visit (lib/site/index.ts, LOCK_BOOT reads it as a page loads). */
function stamp(): void {
  try {
    sessionStorage.setItem(UNLOCKED_KEY, String(Date.now()));
  } catch {
    /* this page only */
  }
}

type Tries = { wrong: number; until: number };

function triesSoFar(): Tries {
  try {
    const seen = JSON.parse(localStorage.getItem(LOCK_TRIES_KEY) ?? "null") as Partial<Tries> | null;
    return { wrong: Number(seen?.wrong) || 0, until: Number(seen?.until) || 0 };
  } catch {
    return { wrong: 0, until: 0 };
  }
}

function noteTries(tries: Tries | null): void {
  try {
    if (tries) localStorage.setItem(LOCK_TRIES_KEY, JSON.stringify(tries));
    else localStorage.removeItem(LOCK_TRIES_KEY);
  } catch {
    /* (nowhere to keep them: the lock itself still holds) */
  }
}

const lockedNow = () => typeof document !== "undefined" && document.documentElement.dataset.locked === "1";
function subscribeLocked(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-locked"] });
  return () => observer.disconnect();
}

/** The screen over everything while the app is locked. In the app's frame (app/layout.tsx). */
export function AppLock() {
  const t = useT();
  const locked = useSyncExternalStore(subscribeLocked, lockedNow, () => false);
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const unlock = useCallback(() => {
    stamp();
    delete document.documentElement.dataset.locked;
    setCode("");
    setProblem(null);
    noteTries(null);
  }, []);

  // (away from the app for a while: locked again when it comes back. Left unlocked, the time it was left is kept, so a
  // page loaded straight after, as when it is read again, opens unlocked)
  useEffect(() => {
    let away = 0;
    const changed = () => {
      if (!kept()) return;
      if (document.visibilityState === "hidden") {
        away = Date.now();
        if (!lockedNow()) stamp();
      } else if (away && Date.now() - away > LOCK_AFTER_MS) lockNow();
    };
    const leaving = () => {
      if (kept() && !lockedNow()) stamp();
    };
    document.addEventListener("visibilitychange", changed);
    window.addEventListener("pagehide", leaving);
    return () => {
      document.removeEventListener("visibilitychange", changed);
      window.removeEventListener("pagehide", leaving);
    };
  }, []);

  async function tryCode(event: React.FormEvent) {
    event.preventDefault();
    const lock = kept();
    if (!lock) return unlock();
    const before = triesSoFar();
    if (Date.now() < before.until) return setProblem(t("Too many tries. Please wait a while, and try again."));
    if ((await hashOf(code, bytes(lock.salt))) === lock.hash) return unlock();
    const wrong = before.wrong + 1;
    const until = wrong < FREE_TRIES ? 0 : Date.now() + Math.min(30_000 * 2 ** (wrong - FREE_TRIES), LONGEST_WAIT_MS);
    noteTries({ wrong, until });
    setCode("");
    setProblem(until ? t("Too many tries. Please wait a while, and try again.") : t("That is not the passcode."));
  }

  async function tryPhone() {
    const lock = kept();
    if (!lock?.credential) return;
    try {
      await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: "public-key", id: bytes(lock.credential) }], userVerification: "required", timeout: 60_000 } });
      unlock();
    } catch {
      setProblem(t("The phone did not unlock it. Use the passcode."));
    }
  }

  async function signOutHere() {
    try {
      localStorage.removeItem(LOCK_KEY);
    } catch {
      /* nothing kept */
    }
    await signOutPhoneAction();
    // (a fresh page, with nothing of the accounts left in it, in place of this one)
    window.location.replace("/");
  }

  if (!locked) return null;
  return (
    <div data-lock-screen className="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-paper p-6 text-ink" role="dialog" aria-modal="true" aria-labelledby="lock-title">
      <h1 id="lock-title" className="headline text-2xl">{t("WePeop is locked")}</h1>
      <form onSubmit={(event) => void tryCode(event)} className="mt-6 w-full max-w-xs space-y-3">
        <label htmlFor="lock-code" className="label">{t("Passcode")}</label>
        <input id="lock-code" type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]*" maxLength={8} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} className="field text-center text-2xl tracking-[0.5em]" autoFocus />
        <button type="submit" className="button button-primary w-full" disabled={code.length < 4}>{t("Unlock")}</button>
        {kept()?.credential ? <button type="button" className="button w-full" onClick={() => void tryPhone()}>{t("Use fingerprint or face")}</button> : null}
        {problem ? <p role="alert" className="error text-center">{problem}</p> : null}
      </form>
      <button type="button" className="button button-small button-quiet mt-8" onClick={() => void signOutHere()}>{t("Forgot it? Sign out of this phone")}</button>
    </div>
  );
}

/** Settings, Safety: setting the lock, the phone's own check, or taking the lock away. */
export function AppLockSetup() {
  const t = useT();
  const [has, setHas] = useState<Kept | null>(null);
  const [code, setCode] = useState("");
  const [again, setAgain] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- kept on this phone only: read once after mounting
    setHas(kept());
  }, []);

  async function set(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\d{4,8}$/.test(code)) return setSaid(t("A passcode is 4 to 8 numbers."));
    if (code !== again) return setSaid(t("The two passcodes are not the same."));
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const lock: Kept = { salt: text64(salt), hash: await hashOf(code, salt) };
    try {
      localStorage.setItem(LOCK_KEY, JSON.stringify(lock));
    } catch {
      return setSaid(t("This phone would not keep it (private browsing?)."));
    }
    stamp();
    setHas(lock);
    setCode("");
    setAgain("");
    setSaid(t("The app lock is on."));
  }

  async function addPhone() {
    const lock = kept();
    if (!lock) return;
    try {
      const made = (await navigator.credentials.create({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          rp: { name: "WePeop", id: window.location.hostname },
          user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "app-lock", displayName: "WePeop app lock" },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
          timeout: 60_000,
        },
      })) as PublicKeyCredential | null;
      if (!made) throw new Error("none");
      const next = { ...lock, credential: text64(made.rawId) };
      localStorage.setItem(LOCK_KEY, JSON.stringify(next));
      setHas(next);
      setSaid(t("Your fingerprint or face can unlock it now, as well as the passcode."));
    } catch {
      setSaid(t("This phone could not set that up. The passcode still works."));
    }
  }

  function remove() {
    try {
      localStorage.removeItem(LOCK_KEY);
    } catch {
      /* nothing kept */
    }
    setHas(null);
    setSaid(t("The app lock is off."));
  }

  return (
    <div className="space-y-3" data-app-lock>
      <p className="text-sm">{has ? t("On, on this phone: it locks when the app is opened, and after a minute away.") : t("Off on this phone. With it on, the app asks for a passcode when it is opened, and after a minute away.")}</p>
      {has ? (
        <div className="flex flex-wrap gap-2">
          {has.credential ? null : <button type="button" className="button button-small" onClick={() => void addPhone()}>{t("Use fingerprint or face too")}</button>}
          <button type="button" className="button button-small" onClick={lockNow}>{t("Lock now")}</button>
          <button type="button" className="button button-small button-quiet" onClick={remove}>{t("Turn it off")}</button>
        </div>
      ) : (
        <form onSubmit={(event) => void set(event)} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} className="field" aria-label={t("A passcode, 4 to 8 numbers")} placeholder={t("Passcode")} />
          <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} value={again} onChange={(event) => setAgain(event.target.value.replace(/\D/g, ""))} className="field" aria-label={t("The passcode again")} placeholder={t("Again")} />
          <button type="submit" className="button button-small">{t("Turn it on")}</button>
        </form>
      )}
      {said ? <p role="status" className="text-sm">{said}</p> : null}
      <p className="hint">{t("It keeps the app from whoever picks up your phone. Your phone's own lock is the stronger one: use both.")}</p>
    </div>
  );
}
