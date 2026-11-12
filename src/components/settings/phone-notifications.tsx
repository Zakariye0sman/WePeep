"use client";

// "Notifications on this phone" (Settings; lib/notifications/push.ts): turned on, what the person is told, and messages written to
// them, appear on this phone with the app closed. The phone asks first (its own question, once); the browser then gets
// an address from its push service, which is kept for this sign-in. Turned off, the address is let go of here and on
// the site. On an iPhone it works only for the app on the home screen: a page in Safari is told so.
import { useT } from "@/components/shell/language";
import { AskingPeeper } from "@/components/peeper/asking-peeper";
import { useEffect, useState, useSyncExternalStore } from "react";

type Can = "checking" | "yes" | "home screen" | "no";
type State = "unknown" | "off" | "on" | "blocked";

const never = () => () => {};

/** What the site said went wrong (shown as it is); anything else is the browser's, in words no help to a person. */
class SiteSaid extends Error {}

/** Whether this browser can be sent notifications at all (an iPhone only for the app on its home screen). */
function canHere(): Can {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return "no";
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
  const t = useT();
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
        throw new SiteSaid(((await kept.json().catch(() => ({}))) as { error?: string }).error ?? t("Notifications could not be turned on. Please try again."));
      }
      setState("on");
    } catch (error) {
      setProblem(error instanceof SiteSaid ? error.message : t("This phone could not set up notifications just now. Please try again later."));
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
      setProblem(t("Notifications could not be turned off just now. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  if (!publicKey) return null;
  return (
    <div className="mt-6 border-t border-rule pt-4" data-acts>
      <AskingPeeper asks="bell" className="mb-2" />
      <h3 className="font-semibold">{t("Notifications on this phone")}</h3>
      <p className="mt-1 text-sm text-ink-soft">{t("So that you hear about replies to your reports, and what happens near your place, when WePeep is closed.")}</p>
      {can === "checking" ? null : can === "no" ? (
        <p className="mt-1 text-ink-soft">{t("This browser cannot show notifications from WePeep.")}</p>
      ) : state === "blocked" ? (
        <p className="mt-1 text-ink-soft">{t("Notifications are blocked for WePeep on this phone. Allow them in the phone's settings, then come back here.")}</p>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span>{state === "on" ? t("On.") : state === "off" ? t("Off.") : ""}</span>
          {state === "on" ? (
            <button type="button" className="button button-small" onClick={() => void turnOff()} disabled={busy}>{t("Turn off")}</button>
          ) : state === "off" ? (
            <button type="button" className="button button-small button-primary" onClick={() => void turnOn()} disabled={busy}>{busy ? t("Working…") : t("Turn on")}</button>
          ) : null}
        </div>
      )}
      {problem ? <p role="alert" className="error mt-2">{problem}</p> : null}
    </div>
  );
}
