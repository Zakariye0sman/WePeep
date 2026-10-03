"use client";

// The arrow at the top of every page but Home: back to the page before, as the browser's own back button would go.
// When there is no page before on this site (a link opened straight from somewhere else, or after a reload), it goes
// to the page above this one instead, so it never takes anyone off the site.
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Pages it is not shown on: Home, and the setting-up steps (which have their own way forward, and redirect back). */
const HIDDEN = (path: string) => path === "/" || path === "/welcome" || path.startsWith("/welcome/");

/** The page above this one. */
export function parentOf(path: string): string {
  const editing = /^(\/post\/[^/]+)\/edit$/.exec(path);
  if (editing) return editing[1];
  for (const section of ["/messages", "/local", "/debate", "/news", "/signin"]) {
    if (path.startsWith(`${section}/`)) return section;
  }
  return "/";
}

export function BackButton() {
  const path = usePathname();
  const router = useRouter();
  // the pages shown in this tab since the site was opened, oldest first (going back takes the last one off)
  const visited = useRef<string[]>([]);

  useEffect(() => {
    const seen = visited.current;
    if (seen[seen.length - 2] === path) seen.pop();
    else if (seen[seen.length - 1] !== path) seen.push(path);
  }, [path]);

  if (HIDDEN(path)) return null;
  return (
    <button
      type="button"
      onClick={() => (visited.current.length > 1 ? router.back() : router.push(parentOf(path)))}
      className="-ml-2 mb-2 flex h-11 w-11 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink"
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
