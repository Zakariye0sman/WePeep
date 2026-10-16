"use client";

// What Prosophic looks like as the installed app (lib/app.ts): tabs, and the top bar's title and back arrow. Every
// piece here is in the page in a browser too, put away by CSS (`hidden`, shown by the `app:` variant), so the same HTML
// serves both and nothing jumps when the page loads.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";

import { BackButton } from "@/components/back-button";
import { REFRESH } from "@/components/pull-to-refresh";
import { APP_TABS, appTabFor, barTitle, CAPTURE, isAppRoot } from "@/lib/app";

const ICON = "h-6 w-6";
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const ICONS: Record<string, React.ReactNode> = {
  "/": (
    <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" {...stroke}>
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
    </svg>
  ),
  "/news": (
    <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" {...stroke}>
      <path d="M4 5h13v14H6a2 2 0 0 1-2-2z" />
      <path d="M17 9h3v8a2 2 0 0 1-2 2" />
      <path d="M8 9h5M8 13h5M8 16h3" />
    </svg>
  ),
  "/clips": (
    <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" {...stroke}>
      <rect x="4" y="3" width="16" height="18" rx="3" />
      <path d="M10 9v6l5-3z" />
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
 * The app's tabs: along the bottom of the screen, where a thumb reaches. The round one in the middle is "report
 * something". (The app is for phones for now; there is no other arrangement of these for a wide screen.)
 */
/**
 * A tap on the tab of the screen one is on: back to its top; already at its top, the screen is read again
 * (components/pull-to-refresh.tsx). The clips scroll within themselves, so it is their top that counts there.
 */
function againOnTab() {
  const clips = document.querySelector<HTMLElement>("[data-clips]");
  const scrolled = clips ? clips.scrollTop : window.scrollY;
  if (scrolled > 4) (clips ?? window).scrollTo({ top: 0, behavior: "smooth" });
  else window.dispatchEvent(new Event(REFRESH));
}

export function AppTabs() {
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
                  event.stopPropagation();   // (no new screen is coming: components/navigation-skeleton.tsx is not told)
                  againOnTab();
                }}
                className={`flex min-w-16 flex-1 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-semibold ${here ? "text-brand-ink" : "text-ink-soft hover:text-ink"}`}
              >
                {/* (every tab's picture sits in a box of one height, so the names under them line up) */}
                <span className="flex h-9 items-center justify-center">
                  {tab.href === CAPTURE ? (
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand text-on-brand shadow-sm">
                      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                    </span>
                  ) : (
                    ICONS[tab.href]
                  )}
                </span>
                <span>{tab.label}</span>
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
