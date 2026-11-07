"use client";

// What WePeop looks like as the installed app (lib/site/app.ts): tabs, and the top bar's title and back arrow. Every
// piece here is in the page in a browser too, put away by CSS (`hidden`, shown by the `app:` variant), so the same HTML
// serves both and nothing jumps when the page loads.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

import { Avatar } from "@/components/people/avatar";
import { BackButton } from "@/components/shell/back-button";
import { REFRESH } from "@/components/shell/pull-to-refresh";
import { APP_TABS, appTabFor, barTitle, CAPTURE, INBOX, isAppRoot } from "@/lib/site/app";
import { useT } from "@/components/shell/language";
import { TAB_PLACES_KEY } from "@/lib/site";

/** What is inside an icon once it is filled in: the colour of the screen, showing through. */
const through = (here: boolean) => (here ? "var(--paper)" : undefined);

const ICONS: Record<string, (here: boolean) => React.ReactNode> = {
  "/": () => <path d="M4 10.2 10.7 4.5a2 2 0 0 1 2.6 0L20 10.2a2 2 0 0 1 .7 1.5v6.8a2 2 0 0 1-2 2H15v-5a1.5 1.5 0 0 0-1.5-1.5h-3A1.5 1.5 0 0 0 9 15.5v5H5.3a2 2 0 0 1-2-2v-6.8a2 2 0 0 1 .7-1.5z" />,
  "/discover": (here) => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.7 8.3-1.8 5a1 1 0 0 1-.6.6l-5 1.8 1.8-5a1 1 0 0 1 .6-.6z" fill={through(here)} stroke={through(here)} />
    </>
  ),
  // (the camera: the owner, 23 October 2026, "change the create button to a camera icon")
  [CAPTURE]: (here) => (
    <>
      <path d="M8.4 6.5 9.6 4.9a2 2 0 0 1 1.6-.9h1.6a2 2 0 0 1 1.6.9l1.2 1.6h2.3a2.6 2.6 0 0 1 2.6 2.6v8.3a2.6 2.6 0 0 1-2.6 2.6H6.1a2.6 2.6 0 0 1-2.6-2.6V9.1a2.6 2.6 0 0 1 2.6-2.6z" />
      <circle cx="12" cy="13" r="3.5" fill={through(here)} stroke={through(here)} />
    </>
  ),
  [INBOX]: (here) => (
    <>
      <path d="M5.6 5.4 3.2 12.3a2 2 0 0 0-.1.6V18a2 2 0 0 0 2 2h13.8a2 2 0 0 0 2-2v-5.1a2 2 0 0 0-.1-.6l-2.4-6.9A2 2 0 0 0 16.5 4h-9a2 2 0 0 0-1.9 1.4z" />
      <path d="M3.2 12.5h4.3a1 1 0 0 1 .9.6l.4.9a1 1 0 0 0 .9.6h4.4a1 1 0 0 0 .9-.6l.4-.9a1 1 0 0 1 .9-.6h4.3" fill="none" stroke={through(here)} />
    </>
  ),
  "/you": () => (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
    </>
  ),
};

/** A tab's icon: thin, rounded lines, filled in for the tab one is on, so that it shows by its shape as well as its colour. */
function TabIcon({ href, here }: { href: string; here: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-[1.625rem] w-[1.625rem]" aria-hidden="true" fill={here ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      {ICONS[href](here)}
    </svg>
  );
}

/**
 * A tap on the tab of the screen one is on: back to its top; already at its top, the screen is read again
 * (components/shell/pull-to-refresh.tsx). The clips scroll within themselves, so it is their top that counts there.
 */
function againOnTab() {
  const clips = document.querySelector<HTMLElement>("[data-clips]");
  const scrolled = clips ? clips.scrollTop : window.scrollY;
  if (scrolled > 4) (clips ?? window).scrollTo({ top: 0, behavior: "smooth" });
  else window.dispatchEvent(new Event(REFRESH));
}

/**
 * Each tab's place: how far down it was scrolled, kept for the visit (sessionStorage) as it is scrolled, so that going
 * back to the tab from the tabs goes back there (the owner, 7 November 2026, as Instagram's and TikTok's tabs keep
 * theirs). Tapping the tab one is already on still goes to its top (againOnTab).
 */
function tabPlaces(): Record<string, number> {
  try {
    return JSON.parse(sessionStorage.getItem(TAB_PLACES_KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}
function keepTabPlace(tab: string, y: number) {
  try {
    sessionStorage.setItem(TAB_PLACES_KEY, JSON.stringify({ ...tabPlaces(), [tab]: Math.round(y) }));
  } catch {
    /* not kept: the tab opens at its top */
  }
}
/** The tab being gone back to from the tabs (so to its place), until it is there. */
let returningTo: string | null = null;

/**
 * The app's tabs: along the bottom of the screen, where a thumb reaches, as pictures alone (the owner, 22 October 2026:
 * "icons not icons with text below it"; each still has its name, for a screen reader and as a tip). The bar is the
 * colour of the screen, with nothing on it but the icons (the owner, 31 October 2026: no green circle, and "the bottom
 * should match the color of the rest of the screen"), frosted, so that it is that colour until something passes behind
 * it; on the black clips it is black (globals.css). The camera in
 * the middle is "report something". The Inbox carries how many things wait in it (messages and notifications), and
 * "You" is the person's own picture, if they have one. (The app is for phones for now; there is no other arrangement
 * for a wide screen.)
 */
export function AppTabs({ waiting = 0, me = null }: { waiting?: number; me?: { avatarId: string | null; username: string | null; displayName: string | null } | null }) {
  const path = usePathname();
  const current = appTabFor(path);
  const t = useT();
  // (on a tab's own screen: its place kept as it is scrolled, and, come back to from the tabs, gone back to; the page
  // may still be drawing, so it is tried for a moment)
  useEffect(() => {
    if (!APP_TABS.some((tab) => tab.href === path)) return;
    let frame = 0;
    const kept = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => keepTabPlace(path, window.scrollY));
    };
    if (returningTo === path) {
      returningTo = null;
      const y = tabPlaces()[path] ?? 0;
      if (y > 0) {
        const from = Date.now();
        const back = () => {
          window.scrollTo(0, y);
          const there = Math.abs(window.scrollY - y) <= 2;
          if ((!there || Date.now() - from < 400) && Date.now() - from < 1500) frame = requestAnimationFrame(back);
          else window.addEventListener("scroll", kept, { passive: true });
        };
        frame = requestAnimationFrame(back);
        return () => {
          cancelAnimationFrame(frame);
          window.removeEventListener("scroll", kept);
        };
      }
    }
    window.addEventListener("scroll", kept, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", kept);
    };
  }, [path]);
  return (
    <nav
      aria-label="App"
      data-app-tabs
      className="fixed inset-x-0 bottom-0 z-50 hidden select-none bg-paper/80 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl app:block"
    >
      <ul className="mx-auto flex h-16 max-w-xl items-stretch">
        {APP_TABS.map((tab) => {
          const here = current === tab.href;
          return (
            <li key={tab.href} className="flex flex-1">
              <Link
                href={tab.href}
                transitionTypes={["nav-tab"]}
                aria-current={here ? "page" : undefined}
                onClick={(event) => {
                  // (another tab, or a page within this tab: go there, and to where that tab was scrolled)
                  if (path !== tab.href) {
                    returningTo = tab.href;
                    return;
                  }
                  event.preventDefault();
                  event.stopPropagation();   // (no new screen is coming: components/shell/navigation-skeleton.tsx is not told)
                  againOnTab();
                }}
                aria-label={tab.href === INBOX && waiting ? `${t(tab.label)}, ${waiting}` : t(tab.label)}
                title={t(tab.label)}
                className={`relative flex min-w-16 flex-1 items-center justify-center ${here ? "text-brand-ink" : "text-ink-soft hover:text-ink"}`}
              >
                {tab.href === "/you" && me?.avatarId ? (
                  // (their own picture, ringed while it is the tab they are on; with none, the icon, not a letter on green)
                  <span className={`rounded-full border-2 ${here ? "border-ink" : "border-transparent"}`}>
                    <Avatar person={me} size={28} />
                  </span>
                ) : (
                  <span className="relative">
                    <TabIcon href={tab.href} here={here} />
                    {tab.href === INBOX && waiting ? (
                      <span className="absolute -right-2.5 -top-1.5 min-w-5 rounded-full bg-[var(--breaking)] px-1 text-center text-[0.6875rem] font-bold leading-5 text-paper" aria-hidden="true">
                        {waiting > 99 ? "99+" : waiting}
                      </span>
                    ) : null}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

// The page's title as the browser has it: it changes when the screen does, and for a post or a profile only the page
// itself knows it.
function subscribeToTitle(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(document.head, { subtree: true, childList: true, characterData: true });
  return () => observer.disconnect();
}

// The page's own large heading, as it is shown (one hidden from the eye does not count): the bar does not say it again.
function subscribeToHeading(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });
  return () => observer.disconnect();
}
function shownHeading(): string {
  const heading = document.querySelector("main h1");
  return heading && heading.getClientRects().length > 0 && heading.getBoundingClientRect().width > 1 ? (heading.textContent ?? "") : "";
}

/** The screen's name, in the app's top bar. (For the eye: a screen reader already has the page's own heading.) */
export function AppBarTitle() {
  const path = usePathname();
  const pageTitle = useSyncExternalStore(subscribeToTitle, () => document.title, () => "");
  const pageHeading = useSyncExternalStore(subscribeToHeading, shownHeading, () => "");
  return <p id="app-bar-title" aria-hidden="true" className="hidden min-w-0 flex-1 truncate text-lg font-semibold app:block">{barTitle(path, pageTitle, pageHeading)}</p>;
}

/**
 * The start of the top bar. In a browser, always what it is given (the logo). In the app, the logo on the main
 * screens and a back arrow on every other.
 */
/** On Home, at the end of the bar, where the apps people know have it. */
export function AppBarSearch() {
  if (usePathname() !== "/") return null;
  return (
    <Link href="/search" aria-label="Search" title="Search" data-online-only="Search needs a connection." className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-surface app:flex">
      <svg viewBox="0 0 24 24" className="h-[1.625rem] w-[1.625rem]" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="7.25" />
        <path d="m20.5 20.5-4.3-4.3" />
      </svg>
    </Link>
  );
}
export function AppBarLead({ children }: { children: React.ReactNode }) {
  const inner = !isAppRoot(usePathname());
  return (
    <>
      <span className={inner ? "contents app:hidden" : "contents"}>{children}</span>
      {inner ? <BackButton placement="bar" /> : null}
    </>
  );
}
