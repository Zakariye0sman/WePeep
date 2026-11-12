"use client";

// More of a feed as the reader comes to its end, as in the feeds people know (the owner, 6 November 2026: the look and
// feel of the other apps, where it fits WePeep): the next page is asked for a screen or so before the last post is
// reached (app/feed-actions.tsx) and comes in under the others. "More", the link it stands in for, is there for a browser
// without JavaScript, and comes back if a page could not be had: tapped, it opens that page on its own, as it always did.
// Keyed by when the page was drawn, so that reading the feed again (pulled down, "New posts") starts it afresh.
//
// While the next page comes, Peeper looks from side to side (the owner, 12 November 2026: "Loading: a small Peeper ...
// in place of a plain spinner"), except at the end of a serious feed (`serious`: Breaking), which keeps a plain one.
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";

import { Peeper } from "@/components/peeper/peeper";

/** A page of a feed: its posts (made on the server), and whether there is a page after it. */
export type MorePage = { list: React.ReactNode; more: boolean };

/** The posts on the screen already (components/posts/post-card.tsx): a post moved down a page meanwhile is not shown twice. */
function shownPosts(): string[] {
  return [...document.querySelectorAll<HTMLElement>("main [data-seen]")].map((card) => card.dataset.seen ?? "").filter(Boolean);
}

/** `href`: the feed's address, to which "&page=" is added for the link. `from`: the first page it brings. */
export function MorePosts({ loadAction, href, from = 1, serious = false }: { loadAction: (page: number, shown: string[]) => Promise<MorePage>; href: string; from?: number; serious?: boolean }) {
  const [pages, setPages] = useState<React.ReactNode[]>([]);
  const [next, setNext] = useState<number | null>(from);
  const [failed, setFailed] = useState(false);
  const [loading, startLoading] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const mark = end.current;
    if (!mark || next === null || failed || loading || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        startLoading(async () => {
          try {
            const page = await loadAction(next, shownPosts());
            startLoading(() => {
              setPages((now) => [...now, page.list]);
              setNext(page.more ? next + 1 : null);
            });
          } catch {
            setFailed(true);
          }
        });
      },
      // (a screen or so ahead: the next page is usually there before it is reached)
      { rootMargin: "0px 0px 1500px 0px" },
    );
    observer.observe(mark);
    return () => observer.disconnect();
  }, [next, failed, loading, loadAction]);
  return (
    <>
      {pages.map((list, at) => (
        <div key={at} data-more-page={at + from}>{list}</div>
      ))}
      {next === null ? null : (
        <div ref={end} className="mt-6 flex min-h-11 items-center justify-center">
          {loading ? (
            serious ? (
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-rule border-t-ink" role="status" aria-label="Loading more" />
            ) : (
              <span role="status" aria-label="Loading more"><Peeper size={56} look blink={false} /></span>
            )
          ) : (
            <Link href={`${href}${href.includes("?") ? "&" : "?"}page=${next}`} className="button">More</Link>
          )}
        </div>
      )}
    </>
  );
}
