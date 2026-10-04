"use client";

// The website leads to the app (the owner's decision, 4 October 2026): Prosophic is made for the phone, and the
// website is the way to it. Across the top of the website's pages, a line says so with one button, "Get the app".
// It is not shown in the installed app (there is nothing to lead to), and "Not now" puts it away on that device: the
// script that runs before the page is drawn (lib/app.ts: APP_BOOT) then leaves it out, so it never flashes.
import Link from "next/link";

import { APP_BANNER_KEY } from "@/lib/app";

export function AppBanner() {
  return (
    <aside aria-label="Get the app" data-get-app className="border-b border-rule bg-raised app:hidden">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- the app's own icon, a small picture served by this site */}
        <img src="/icons/icon-192.png" alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-[22%] border border-rule" />
        <p className="min-w-0 flex-1 text-sm leading-snug">
          <strong className="font-semibold">Prosophic is made for your phone.</strong>{" "}
          <span className="hidden text-ink-soft sm:inline">Report from where you are, with the app.</span>
        </p>
        <Link href="/app" className="button button-primary button-small shrink-0 whitespace-nowrap">Get the app</Link>
        <button
          type="button"
          aria-label="Not now"
          title="Not now"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink"
          onClick={() => {
            document.documentElement.dataset.appBanner = "off";
            try {
              localStorage.setItem(APP_BANNER_KEY, new Date().toISOString().slice(0, 10));
            } catch {
              /* storage turned off: put away for this page only */
            }
          }}
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
    </aside>
  );
}
