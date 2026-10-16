"use client";

// "Notifications on this phone" (Settings; lib/push.ts): turned on, what the person is told, and messages written to
// them, appear on this phone with the app closed. The phone asks first (its own question, once); the browser then gets
// an address from its push service, which is kept for this sign-in. Turned off, the address is let go of here and on
// the site. On an iPhone it works only for the app on the home screen: a page in Safari is told so.
import { useEffect, useState, useSyncExternalStore } from "react";

type Can = "checking" | "yes" | "home screen" | "no";
type State = "unknown" | "off" | "on" | "blocked";

const never = () => () => {};

/** What the site said went wrong (shown as it is); anything else is the browser's, in words no help to a person. */
class SiteSaid extends Error {}

/** Whether this browser can be sent notifications at all (an iPhone only for the app on its home screen). */
function canHere(): Can {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    const iPhone = /iPhone|iPad|iPod/.test(navigator.userAgent);
    const installed = (navigator as { standalone?: boolean }).standalone === true || window.matchMedia("(display-mode: standalone)").matches;
    return iPhone && !installed ? "home screen" : "no";
  }
  return "yes";
}

/** The site's public key, as the browser wants it (bytes, from the base64url the site keeps it in). */
function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const plain = atob(key.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(key.length / 4) * 4, "="));
  const bytes = new Uint8Array(new ArrayBuffer(plain.length));
  for (let at = 0; at < plain.length; at += 1) bytes[at] = plain.charCodeAt(at);
  return bytes;
}

export function PhoneNotifications({ publicKey }: { publicKey: string | null }) {
  const can = useSyncExternalStore(never, canHere, () => "checking" as Can);
  const [state, setState] = useState<State>("unknown");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // where this phone stands now: blocked, or turned on (the browser still holds an address), or off
  useEffect(() => {
    if (can !== "yes" || !publicKey) return;
    let gone = false;
    void (async () => {
      const registration = await navigator.serviceWorker.ready;
      const held = await registration.pushManager.getSubscription();
      if (!gone) setState(Notification.permission === "denied" ? "blocked" : held ? "on" : "off");
    })().catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [can, publicKey]);

  async function turnOn() {
    if (!publicKey) return;
    setBusy(true);
    setProblem(null);
    try {
      const answer = await Notification.requestPermission();
      if (answer !== "granted") return setState(answer === "denied" ? "blocked" : "off");
      const registration = await navigator.serviceWorker.ready;
      const phone = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      const kept = await fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(phone) });
      if (!kept.ok) {
        await phone.unsubscribe().catch(() => undefined);
        throw new SiteSaid(((await kept.json().catch(() => ({}))) as { error?: string }).error ?? "Notifications could not be turned on. Please try again.");
      }
      setState("on");
    } catch (error) {
      setProblem(error instanceof SiteSaid ? error.message : "This phone could not set up notifications just now. Please try again later.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setProblem(null);
    try {
      const registration = await navigator.serviceWorker.ready;
      const phone = await registration.pushManager.getSubscription();
      if (phone) {
        await fetch("/api/push", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: phone.endpoint }) });
        await phone.unsubscribe();
      }
      setState("off");
    } catch {
      setProblem("Notifications could not be turned off just now. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-5 border-t border-rule pt-4" data-acts>
      <h3 className="font-semibold">Notifications on this phone</h3>
      {!publicKey ? (
        <p className="mt-1 text-ink-soft">Not available yet.</p>
      ) : can === "checking" ? null : can === "home screen" ? (
        <p className="mt-1 text-ink-soft">On an iPhone, notifications come to the app on the home screen: add Prosophic to your home screen, open it from there, then turn them on here.</p>
      ) : can === "no" ? (
        <p className="mt-1 text-ink-soft">This browser cannot show notifications from Prosophic.</p>
      ) : state === "blocked" ? (
        <p className="mt-1 text-ink-soft">Notifications are blocked for Prosophic on this phone. Allow them in the phone&apos;s settings, then come back here.</p>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span>{state === "on" ? "On." : state === "off" ? "Off." : ""}</span>
          {state === "on" ? (
            <button type="button" className="button button-small" onClick={() => void turnOff()} disabled={busy}>Turn off</button>
          ) : state === "off" ? (
            <button type="button" className="button button-small button-primary" onClick={() => void turnOn()} disabled={busy}>{busy ? "Working…" : "Turn on"}</button>
          ) : null}
        </div>
      )}
      {problem ? <p role="alert" className="error mt-2">{problem}</p> : null}
    </div>
  );
}
