// The bar across the top of every page. On the website: the logo (which is Home), the places, search, and "Get the
// app". The website is for looking around, so it has no way in and nothing to do (the owner's decision, 4 October 2026).
//
// Opened as the installed app (lib/app.ts) it is an app's top bar instead: the logo or a back arrow, the screen's
// name, and search, notifications, messages and "You". The places are the tabs (components/app-shell.tsx), and the
// report button is the round one among them. Which it is, is decided by CSS (the `app:` classes), not here.
//
import Link from "next/link";

import { AppBarLead, AppBarTitle } from "@/components/app-shell";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import type { Viewer } from "@/lib/session";

// ("How it works" is not one of them: the owner took it out of the bar. It is at the foot of every page, and on the
// "You" screen in the app.)
const PLACES = [
  { href: "/", label: "Reports" },
  { href: "/news", label: "News" },
  { href: "/local", label: "Local" },
  { href: "/debate", label: "Debate" },
];

function Count({ n }: { n: number }) {
  return n ? <span className="absolute right-0 top-0 min-w-5 rounded-full bg-brand px-1 text-center text-xs font-bold leading-5 text-on-brand">{n > 99 ? "99+" : n}</span> : null;
}

export function SiteHeader({ viewer, unread = 0, notices = 0 }: { viewer: Viewer | null; unread?: number; notices?: number }) {
  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-paper/95 backdrop-blur">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-raised focus:px-3 focus:py-2">
        Skip to content
      </a>
      {/* On a phone the places sit on a row of their own under the logo and the buttons, so none is squeezed out. */}
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 px-4 py-2 app:gap-x-1">
        <AppBarLead>
          <Link href="/" aria-label="Prosophic, home" className="flex shrink-0 items-center app:mr-2">
            <Logo className="h-9 w-9" />
          </Link>
        </AppBarLead>
        <AppBarTitle />
        <span className="flex-1 app:hidden sm:hidden" />
        <nav aria-label="Main" className="order-last -mx-1 flex w-full min-w-0 items-center gap-1 overflow-x-auto pt-1 text-sm font-semibold app:hidden sm:order-none sm:mx-0 sm:w-auto sm:flex-1 sm:pt-0">
          {PLACES.map((place) => (
            <Link key={place.href} href={place.href} className="whitespace-nowrap rounded-md px-3 py-2 text-ink-soft hover:bg-surface hover:text-ink">
              {place.label}
            </Link>
          ))}
        </nav>
        {/* (the light-or-dark switch: in the bar on the website, on the "You" screen in the app) */}
        <span className="flex app:hidden"><ThemeToggle /></span>
        <Link href="/search" className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink app:h-10 app:w-10" aria-label="Search" title="Search">
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
        </Link>
        {/* (the website leads to the app: after the search icon, where the owner asked for it. It is the one place
            "Get the app" is said on a page, so it is there at every width.) */}
        <Link href="/app" data-get-app className="button button-small whitespace-nowrap app:hidden">
          Get the app
        </Link>
        {viewer ? (
          <>
            <Link href="/notifications" className="relative hidden h-11 w-11 app:flex shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink app:h-10 app:w-10" aria-label={notices ? `Notifications, ${notices} new` : "Notifications"} title="Notifications">
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
              </svg>
              <Count n={notices} />
            </Link>
            <Link href="/messages" className="relative hidden h-11 w-11 app:flex shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink app:h-10 app:w-10" aria-label={unread ? `Messages, ${unread} new` : "Messages"} title="Messages">
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
              </svg>
              <Count n={unread} />
            </Link>
            {/* (in the app: the "You" screen, which has all of this and what the website keeps at the foot of the page) */}
            <Link href="/you" aria-label="You" title="You" className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-brand bg-raised font-bold text-brand-ink app:flex">
              {(viewer.displayName || viewer.username).slice(0, 1).toUpperCase()}
            </Link>
          </>
        ) : (
          <>
            {/* (signing in is in the app: the website has no way in) */}
            <Link href="/signin" className="button button-primary hidden whitespace-nowrap app:inline-flex">
              Sign in
            </Link>
            <Link href="/you" aria-label="More" title="More" className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink app:flex">
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </Link>
          </>
        )}
      </div>
    </header>
  );
}
