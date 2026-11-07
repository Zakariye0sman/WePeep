"use client";

// Whether there is a connection, said at the top of the screen (the owner, 7 November 2026, as the apps people know say
// it): "No internet connection" while there is none, then a green "Back online" for two seconds when it returns. While
// the bar shows, the page and its top bars move down under it (globals.css), so it covers nothing. While there is no
// connection the page is marked (data-connection="offline" on <html>): what needs one is greyed ([data-online-only],
// whose value says why) and, tapped, says why instead of failing.
import { useSyncExternalStore } from "react";

import { useT } from "@/components/shell/language";
import { toast } from "@/components/shell/toasts";

type State = "online" | "offline" | "back";

let state: State = "online";
let started = false;
let backTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(now: State) {
  state = now;
  const root = document.documentElement;
  if (now === "online") delete root.dataset.connection;
  else root.dataset.connection = now;
  for (const listener of listeners) listener();
}

/** What needs a connection, tapped with none: it says why, and does nothing. */
function guard(event: MouseEvent) {
  if (state !== "offline") return;
  const asked = (event.target as Element | null)?.closest?.("[data-online-only]");
  if (!asked) return;
  event.preventDefault();
  event.stopPropagation();
  toast({ text: asked.getAttribute("data-online-only") || "That needs a connection." });
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  if (navigator.onLine === false) set("offline");
  window.addEventListener("offline", () => {
    clearTimeout(backTimer);
    set("offline");
  });
  window.addEventListener("online", () => {
    clearTimeout(backTimer);
    if (state !== "offline") return;
    set("back");
    backTimer = setTimeout(() => set("online"), 2000);
  });
  document.addEventListener("click", guard, true);
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** "online", "offline", or "back" (online again, for two seconds). */
export function useConnection(): State {
  return useSyncExternalStore(subscribe, () => state, () => "online");
}

/** Whether there is no connection just now (for code that runs outside React). */
export const offlineNow = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** The bar along the top, in every page (app/layout.tsx). */
export function ConnectionBar() {
  const t = useT();
  const now = useConnection();
  if (now === "online") return null;
  return (
    <div
      role="status"
      aria-live="polite"
      data-connection-bar={now}
      className={`fixed inset-x-0 top-0 z-[70] flex h-7 items-center justify-center gap-1.5 text-[0.8125rem] font-semibold ${now === "offline" ? "bg-ink text-paper" : "bg-[color:var(--brand)] text-white"}`}
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {now === "offline" ? (
          <path d="M3 3l18 18M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 4.2-2.4M19 12.9a10 10 0 0 0-2.1-1.5M1.6 9.3a15 15 0 0 1 4.6-2.9M22.4 9.3A15 15 0 0 0 11 5.6M12 20h.01" />
        ) : (
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        )}
      </svg>
      {t(now === "offline" ? "No internet connection" : "Back online")}
    </div>
  );
}
