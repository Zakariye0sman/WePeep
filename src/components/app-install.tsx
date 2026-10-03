"use client";

// Prosophic as an installed app (APP.md): starting its service worker (public/sw.js: the "You're offline" page), and
// the Install button, which works where the browser offers to install (Chrome and Edge, on Android and on computers).
// On an iPhone there is no such offer to make: the person adds it from Safari's Share menu, and the page says how.
import { useEffect, useState, useSyncExternalStore } from "react";

type InstallOffer = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

// The browser's offer to install arrives once, perhaps before the button is on the page: kept here until it is used.
let offer: InstallOffer | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();   // (not the browser's own banner: the button on /app asks when the person wants it)
    offer = event as InstallOffer;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
    changed();
  });
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** In every page: starts the service worker, and keeps the colour around the app in step with the look. Shows nothing. */
export function RegisterApp() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);   // (without it the site works as before)
  }, []);
  useEffect(() => {
    // The colour a phone gives the status bar above the app (and a computer gives the window's title bar) is the
    // page's paper: cream, or near-black once someone has chosen the dark look.
    const match = () => {
      const paper = getComputedStyle(document.documentElement).getPropertyValue("--paper").trim();
      if (paper) document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute("content", paper));
    };
    match();
    const look = new MutationObserver(match);
    look.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => look.disconnect();
  }, []);
  return null;
}

/** Whether this page is running as the installed app (in its own window), not in a browser tab: as lib/app.ts marked it. */
function runningAsApp(): boolean {
  return document.documentElement.dataset.app === "1";
}

export function InstallButton() {
  const canInstall = useSyncExternalStore(subscribe, () => offer !== null, () => false);
  const asApp = useSyncExternalStore(() => () => undefined, runningAsApp, () => false);
  const [outcome, setOutcome] = useState<"accepted" | "dismissed" | null>(null);

  if (asApp) return <p role="status" className="card p-4">You are using the Prosophic app.</p>;
  if (outcome === "accepted") return <p role="status" className="card p-4">Installed. Look for the Prosophic icon on your home screen or in your apps.</p>;
  if (!canInstall) {
    return <p className="card p-4 text-ink-soft">Your browser has not offered to install it here. Follow the steps for your device below.</p>;
  }
  return (
    <div>
      <button
        type="button"
        className="button button-primary min-h-12 px-6"
        onClick={async () => {
          const asked = offer;
          if (!asked) return;
          await asked.prompt();
          const choice = await asked.userChoice;
          offer = null;   // (a browser's offer can be used once)
          changed();
          setOutcome(choice.outcome);
        }}
      >
        Install Prosophic
      </button>
      {outcome === "dismissed" ? <p role="status" className="hint mt-2">Not installed. You can install it later from your browser&apos;s menu.</p> : null}
    </div>
  );
}
