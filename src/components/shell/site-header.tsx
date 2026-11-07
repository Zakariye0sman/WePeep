// The bar across the top of every page. On the website: the logo (which is Home), the places, search, and "Get the
// app". The website is for looking around, so it has no way in and nothing to do (the owner's decision, 4 October 2026).
//
// Opened as the installed app (lib/site/app.ts) it is an app's top bar instead: the logo or a back arrow, and the screen's
// name (and "Sign in" for someone who is not). Since 22 October 2026 (the owner) nothing else but search on Home: it is also at the top of
// the Inbox and of the clips, messages and notifications are in the Inbox, and "You" is the tab at the lower right
// (components/shell/app-shell.tsx). A screen with a bar of its own (the Inbox, the clips) has this one put away
// (globals.css, [data-own-bar]). Which it is, is decided by CSS (the `app:` classes), not here.
//
import Link from "next/link";

import { AppBarLead, AppBarTitle, AppBarSearch } from "@/components/shell/app-shell";
import { Logo } from "@/components/shell/logo";
import { MainNav } from "@/components/shell/main-nav";
import { ThemeToggle } from "@/components/settings/theme-toggle";
import type { Viewer } from "@/lib/accounts/session";

export function SiteHeader({ viewer }: { viewer: Viewer | null }) {
  return (
    <header className="sticky top-0 z-40 bg-paper/80 backdrop-blur-xl">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-raised focus:px-3 focus:py-2">
        Skip to content
      </a>
      {/* On a phone the places sit on a row of their own under the logo and the buttons, so none is squeezed out. */}
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 px-4 py-2 app:gap-x-1">
        <AppBarLead>
          <Link href="/" aria-label="WePeop, home" className="flex shrink-0 items-center app:mr-2">
            <Logo className="h-7 w-auto" />
          </Link>
        </AppBarLead>
        <AppBarTitle />
        <AppBarSearch />
        <span className="flex-1 app:hidden sm:hidden" />
        <MainNav />
        {/* (the light-or-dark switch: in the bar on the website, on the "You" screen in the app) */}
        <span className="flex app:hidden"><ThemeToggle /></span>
        <Link href="/search" data-online-only="Search needs a connection." className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink app:hidden" aria-label="Search" title="Search">
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
        </Link>
        {/* (the website leads to the app: after the search icon, where the owner asked for it. It is the one place
            "Get the app" is said on a page, so it is there at every width, in the logo's green.) */}
        <Link href="/app" data-get-app className="button button-primary button-small whitespace-nowrap app:hidden">
          Get the app
        </Link>
        {/* (signing in is in the app: the website has no way in) */}
        {viewer ? null : (
          <Link href="/signin" className="button button-primary hidden whitespace-nowrap app:inline-flex">
            Sign in
          </Link>
        )}
      </div>
    </header>
  );
}
