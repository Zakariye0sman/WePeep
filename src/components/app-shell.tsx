"use client";

// What Prosophic looks like as the installed app (lib/app.ts): tabs, and the top bar's title and back arrow. Every
// piece here is in the page in a browser too, put away by CSS (`hidden`, shown by the `app:` variant), so the same HTML
// serves both and nothing jumps when the page loads.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";

import { BackButton } from "@/components/back-button";
import { APP_TABS, appTabFor, appTitle, isAppRoot } from "@/lib/app";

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
  "/debate": (
    <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" {...stroke}>
      <path d="M3 5h11v8H8l-3 3v-3H3z" />
      <path d="M14 9h7v8h-2v3l-3-3h-5v-1" />
    </svg>
  ),
  "/local": (
    <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" {...stroke}>
      <path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z" />
      <circle cx="12" cy="11" r="2.2" />
    </svg>
  ),
};

/**
 * The app's tabs: along the bottom of a phone, where a thumb reaches; in the middle of the top bar on a wide window.
 * The round one in the middle is "report something".
 */
export function AppTabs() {
  const current = appTabFor(usePathname());
  return (
    <nav
      aria-label="App"
      className="fixed inset-x-0 bottom-0 z-50 hidden select-none border-t border-rule bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur app:block lg:inset-x-auto lg:bottom-auto lg:left-1/2 lg:top-0 lg:-translate-x-1/2 lg:border-t-0 lg:bg-transparent lg:pb-0 lg:backdrop-blur-none"
    >
      <ul className="mx-auto flex h-16 max-w-xl items-stretch lg:h-[3.75rem] lg:gap-2">
        {APP_TABS.map((tab) => {
          const here = current === tab.href;
          return (
            <li key={tab.href} className="flex flex-1 lg:flex-none">
              <Link
                href={tab.href}
                aria-current={here ? "page" : undefined}
                className={`flex min-w-16 flex-1 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-semibold lg:min-w-20 ${here ? "text-brand-ink" : "text-ink-soft hover:text-ink"}`}
              >
                {/* (every tab's picture sits in a box of one height, so the names under them line up) */}
                <span className="flex h-9 items-center justify-center">
                  {tab.href === "/new" ? (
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

/** The screen's name, in the app's top bar. (For the eye: a screen reader already has the page's own heading.) */
export function AppBarTitle() {
  const path = usePathname();
  const pageTitle = useSyncExternalStore(subscribeToTitle, () => document.title, () => "");
  return <p id="app-bar-title" aria-hidden="true" className="hidden min-w-0 flex-1 truncate text-lg font-semibold app:block">{appTitle(path, pageTitle)}</p>;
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
