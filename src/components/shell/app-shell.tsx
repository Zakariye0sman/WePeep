"use client";

// What Prosophic looks like as the installed app (lib/site/app.ts): tabs, and the top bar's title and back arrow. Every
// piece here is in the page in a browser too, put away by CSS (`hidden`, shown by the `app:` variant), so the same HTML
// serves both and nothing jumps when the page loads.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";

import { Avatar } from "@/components/people/avatar";
import { BackButton } from "@/components/shell/back-button";
import { REFRESH } from "@/components/shell/pull-to-refresh";
import { APP_TABS, appTabFor, barTitle, CAPTURE, INBOX, isAppRoot } from "@/lib/site/app";

const ICON = "h-6 w-6";
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const ICONS: Record<string, React.ReactNode> = {
  "/": (
    <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" {...stroke}>
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
    </svg>
  ),
  [INBOX]: (
    <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" {...stroke}>
      <path d="M3 13.5 5.6 5.7A1 1 0 0 1 6.5 5h11a1 1 0 0 1 .9.7l2.6 7.8V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
      <path d="M3 13.5h5l1.5 2.5h5l1.5-2.5h5" />
    </svg>
  ),
  "/you": (
    <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" {...stroke}>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </svg>
  ),
  "/discover": (
    <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" {...stroke}>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </svg>
  ),
};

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
 * The app's tabs: along the bottom of the screen, where a thumb reaches, as pictures alone (the owner, 22 October 2026:
 * "icons not icons with text below it"; each still has its name, for a screen reader and as a tip). The round one in
 * the middle is "report something". The Inbox carries how many things wait in it (messages and notifications), and
 * "You" is the person's own picture. (The app is for phones for now; there is no other arrangement for a wide screen.)
 */
export function AppTabs({ waiting = 0, me = null }: { waiting?: number; me?: { avatarId: string | null; username: string | null; displayName: string | null } | null }) {
  const path = usePathname();
  const current = appTabFor(path);
  return (
    <nav
      aria-label="App"
      className="fixed inset-x-0 bottom-0 z-50 hidden select-none border-t border-rule bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur app:block"
    >
      <ul className="mx-auto flex h-16 max-w-xl items-stretch">
        {APP_TABS.map((tab) => {
          const here = current === tab.href;
          return (
            <li key={tab.href} className="flex flex-1">
              <Link
                href={tab.href}
                aria-current={here ? "page" : undefined}
                onClick={(event) => {
                  if (!here || path !== tab.href) return;   // (another screen, or a page within this tab: go there)
                  event.preventDefault();
                  event.stopPropagation();   // (no new screen is coming: components/shell/navigation-skeleton.tsx is not told)
                  againOnTab();
                }}
                aria-label={tab.href === INBOX && waiting ? `${tab.label}, ${waiting} new` : tab.label}
                title={tab.label}
                className={`relative flex min-w-16 flex-1 items-center justify-center ${here ? "text-brand-ink" : "text-ink-soft hover:text-ink"}`}
              >
                {tab.href === CAPTURE ? (
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand text-on-brand shadow-sm">
                    {/* (the camera: the owner, 23 October 2026, "change the create button to a camera icon") */}
                    <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 8.5h2.8l1.7-2.5h7l1.7 2.5H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1z" />
                      <circle cx="12" cy="13.5" r="3.3" />
                    </svg>
                  </span>
                ) : tab.href === "/you" && me ? (
                  // (their own picture, ringed in green while it is the tab they are on)
                  <span className={`rounded-full border-2 ${here ? "border-brand" : "border-transparent"}`}>
                    <Avatar person={me} size={28} />
                  </span>
                ) : (
                  <span className="relative">
                    {ICONS[tab.href]}
                    {tab.href === INBOX && waiting ? (
                      <span className="absolute -right-2.5 -top-1.5 min-w-5 rounded-full bg-brand px-1 text-center text-[0.6875rem] font-bold leading-5 text-on-brand" aria-hidden="true">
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
export function AppBarLead({ children }: { children: React.ReactNode }) {
  const inner = !isAppRoot(usePathname());
  return (
    <>
      <span className={inner ? "contents app:hidden" : "contents"}>{children}</span>
      {inner ? <BackButton placement="bar" /> : null}
    </>
  );
}
