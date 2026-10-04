// The bar across the top of every page: the logo (which is Home), the places, and the way in.
//
// Opened as the installed app (lib/app.ts) it is an app's top bar instead: the logo or a back arrow, the screen's
// name, and search, notifications, messages and "You". The places are the tabs (components/app-shell.tsx), and the
// report button is the round one among them. Which it is, is decided by CSS (the `app:` classes), not here.
//
// This file must export nothing but the bar. It holds a server action (signing out), and passing another file's
// export through it (the logo, once) made the bundler leave that action out of its list: "Sign out" then failed with
// "Failed to find Server Action". Pages take the logo from components/logo.tsx.
import Link from "next/link";

import { signOut } from "@/auth";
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
        {/* (on a phone, someone signed in finds the light-or-dark switch in their account menu, to leave room; in the
            app it is on the "You" screen) */}
        <span className="contents app:hidden">
          <span className={viewer ? "hidden sm:flex" : "flex"}><ThemeToggle /></span>
        </span>
        <Link href="/search" className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink app:h-10 app:w-10" aria-label="Search" title="Search">
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
        </Link>
        {/* (the website leads to the app: after the search icon, where the owner asked for it; on a phone's narrow bar
            the line above the bar says it instead) */}
        <Link href="/app" className="button button-small hidden whitespace-nowrap app:hidden md:inline-flex">
          Get the app
        </Link>
        {viewer ? (
          <>
            <Link href="/notifications" className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink app:h-10 app:w-10" aria-label={notices ? `Notifications, ${notices} new` : "Notifications"} title="Notifications">
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
              </svg>
              <Count n={notices} />
            </Link>
            <Link href="/messages" className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink app:h-10 app:w-10" aria-label={unread ? `Messages, ${unread} new` : "Messages"} title="Messages">
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
              </svg>
              <Count n={unread} />
            </Link>
            <Link href="/new" className="button button-primary whitespace-nowrap px-3 app:hidden sm:px-4" aria-label="Report">
              <span aria-hidden="true">+</span>
              <span className="hidden sm:inline">Report</span>
            </Link>
            {/* (in the app: the "You" screen, which has all of this and what the website keeps at the foot of the page) */}
            <Link href="/you" aria-label="You" title="You" className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-brand bg-raised font-bold text-brand-ink app:flex">
              {(viewer.displayName || viewer.username).slice(0, 1).toUpperCase()}
            </Link>
            <details className="relative app:hidden">
              <summary className="flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-full border-2 border-brand bg-raised font-bold text-brand-ink" aria-label="Your account">
                {(viewer.displayName || viewer.username).slice(0, 1).toUpperCase()}
              </summary>
              <div className="absolute right-0 mt-2 w-56 rounded-xl border border-rule bg-raised p-2 shadow-lg">
                <p className="px-3 py-2 text-sm text-ink-soft">@{viewer.username}</p>
                <Link href={`/u/${viewer.username}`} className="block rounded-md px-3 py-2 hover:bg-surface">
                  Your profile
                </Link>
                <Link href="/settings" className="block rounded-md px-3 py-2 hover:bg-surface">
                  Settings
                </Link>
                <Link href="/messages" className="block rounded-md px-3 py-2 hover:bg-surface">
                  Messages
                </Link>
                <Link href="/notifications" className="block rounded-md px-3 py-2 hover:bg-surface">
                  Notifications
                </Link>
                <div className="flex items-center gap-2 rounded-md px-1 sm:hidden">
                  <ThemeToggle />
                  <span className="text-sm text-ink-soft">Light or dark</span>
                </div>
                <Link href="/feedback" className="block rounded-md px-3 py-2 hover:bg-surface">
                  Give feedback
                </Link>
                {viewer.role === "MODERATOR" || viewer.role === "ADMIN" ? (
                  <Link href="/moderation" className="block rounded-md px-3 py-2 hover:bg-surface">
                    Moderation
                  </Link>
                ) : null}
                {viewer.role === "ADMIN" ? (
                  <Link href="/feedback/inbox" className="block rounded-md px-3 py-2 hover:bg-surface">
                    Feedback inbox
                  </Link>
                ) : null}
                <form
                  action={async () => {
                    "use server";
                    await signOut({ redirectTo: "/" });
                  }}
                >
                  <button type="submit" className="block w-full rounded-md px-3 py-2 text-left hover:bg-surface">
                    Sign out
                  </button>
                </form>
              </div>
            </details>
          </>
        ) : (
          <>
            <Link href="/signin" className="button button-primary whitespace-nowrap">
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
