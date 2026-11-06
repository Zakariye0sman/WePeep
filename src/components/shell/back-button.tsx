"use client";

// The back arrow: back to the page before, as the browser's own back button would go. When there is no page before on
// this site (a link opened straight from somewhere else, or after a reload), it goes to the page above this one
// instead, so it never takes anyone off the site.
//
// It has two places. In a browser it sits at the top of every page but Home. In the installed app (lib/site/app.ts) it is
// in the bar at the top of every screen but the app's main ones, where a phone's own apps have theirs; the one in the
// page is then put away, except on the sign-in pages, which have no bar.
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

/** Pages the one in the page is not shown on: Home, the clips and the camera (which fill the screen), and the
 *  setting-up steps (which have their own way forward). */
const HIDDEN = (path: string) => path === "/" || path === "/clips" || path === "/capture" || path === "/inbox" || path === "/welcome" || path.startsWith("/welcome/");
/** Pages with no bar at the top, where the one in the page stays even in the app. */
const NO_BAR = (path: string) => path === "/signin" || path.startsWith("/signin/");

/** The page above this one. */
export function parentOf(path: string): string {
  const editing = /^(\/post\/[^/]+)\/edit$/.exec(path);
  if (editing) return editing[1];
  // (a conversation, and notifications, are opened from the Inbox; a newsroom's story from Home)
  if (path.startsWith("/messages/") || path === "/notifications") return "/inbox";
  for (const section of ["/discover", "/signin"]) {
    if (path.startsWith(`${section}/`)) return section;
  }
  return "/";
}

// The pages shown in this tab since the site was opened, oldest first (going back takes the last one off). Kept here,
// not in either arrow, because the arrow in the bar comes and goes with the screens it is on.
const visited: string[] = [];

/** Back to the page before, or (with none before on this site) to the page above: the arrow, and a swipe from the
 *  left edge on an iPhone (components/shell/swipe-back.tsx). */
export function goBack(router: ReturnType<typeof useRouter>, path: string): void {
  // (the screens slide back, whichever way it goes: app/template.tsx)
  document.documentElement.dataset.navBack = "1";
  if (visited.length > 1) router.back();
  else router.push(parentOf(path));
}

export function BackButton({ placement = "page" }: { placement?: "page" | "bar" }) {
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (placement !== "page") return;   // (the one in the page is always there: it keeps the list)
    if (visited[visited.length - 2] === path) visited.pop();
    else if (visited[visited.length - 1] !== path) visited.push(path);
  }, [path, placement]);

  if (placement === "page" && HIDDEN(path)) return null;
  const shape =
    placement === "bar"
      ? "hidden h-10 w-10 shrink-0 app:flex"
      : `-ml-2 mb-2 flex h-11 w-11 ${NO_BAR(path) ? "" : "app:hidden"}`;
  return (
    <button
      type="button"
      onClick={() => goBack(router, path)}
      className={`${shape} items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink`}
      aria-label="Go back"
      title="Go back"
    >
      <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M19 12H5" />
        <path d="M11 6l-6 6 6 6" />
      </svg>
    </button>
  );
}
