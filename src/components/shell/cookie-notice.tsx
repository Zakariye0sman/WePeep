"use client";

// The notice about cookies, shown at the bottom of the page to someone who has not seen it before.
//
// It tells people what the site keeps and where to read about it, and it has one button. It does not ask anyone to
// "accept" or "reject": the only cookies here are the ones that sign a person in, and a choice that changed nothing
// would be a pretend one. (If the site ever used an optional cookie, this is where the real choice would go.)
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { mapboxMaps } from "@/lib/places/map-provider";
import { COOKIE_NOTICE_KEY } from "@/lib/site";

const CHANGED = "prosophic:cookie-notice";

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);   // read in another tab: gone in this one too
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

let closedOnThisPage = false;

/** Has this browser been shown the notice and said OK? (If its storage cannot be read, the notice is simply shown.) */
function seen(): boolean {
  if (closedOnThisPage) return true;
  try {
    return window.localStorage.getItem(COOKIE_NOTICE_KEY) !== null;
  } catch {
    return false;
  }
}

export function CookieNotice() {
  // On the server, and until the browser has been asked, nothing is shown: the notice never flashes at someone who
  // has already read it.
  const hidden = useSyncExternalStore(subscribe, seen, () => true);
  if (hidden) return null;

  function dismiss() {
    closedOnThisPage = true;
    try {
      window.localStorage.setItem(COOKIE_NOTICE_KEY, new Date().toISOString().slice(0, 10));
    } catch {
      /* private mode: it stays closed for this page only */
    }
    window.dispatchEvent(new Event(CHANGED));
  }

  return (
    <aside id="cookie-notice" aria-label="Cookies" className="fixed inset-x-0 bottom-0 z-50 p-3 sm:inset-x-auto sm:left-4 sm:bottom-4 sm:max-w-md sm:p-0">
      <div className="rounded-xl border border-rule-strong bg-raised p-4 shadow-lg">
        <p className="font-semibold">Cookies on Prosophic</p>
        <p className="mt-1 text-sm">
          We only use the cookies needed to sign you in, and nothing is set while you just read{mapboxMaps ? ", except that Mapbox, which draws the maps, keeps a note in your browser to count the maps it loads" : ""}. The details are in the <Link href="/cookies" className="link">Cookie Policy</Link> and the <Link href="/privacy" className="link">Privacy Policy</Link>.
        </p>
        <button type="button" className="button button-primary button-small mt-3" onClick={dismiss}>OK</button>
      </div>
    </aside>
  );
}
