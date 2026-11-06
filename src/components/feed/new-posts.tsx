"use client";

// "New posts" over a feed (the owner, 15 October 2026): every minute while the screen is in front of the reader, the
// site is asked how many posts have come into this feed since the page was drawn (lib/posts/queries.ts,
// newPostsSince); when there are some, a button says how many, and a tap on it goes to the top and reads the feed again.
// Breaking and Following only: the feeds a new post comes into at the top.
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useT } from "@/components/shell/language";

const EVERY_MS = 60_000;

export function NewPosts({ tab, since }: { tab: string; since: string }) {
  const t = useT();
  const router = useRouter();
  const [count, setCount] = useState(0);

  useEffect(() => {
    let gone = false;
    const ask = async () => {
      if (document.hidden) return;
      try {
        const answer = await fetch(`/api/posts/new?tab=${encodeURIComponent(tab)}&since=${encodeURIComponent(since)}`, { cache: "no-store" });
        if (answer.ok && !gone) setCount(((await answer.json()) as { count: number }).count);
      } catch {
        /* no connection just now: asked again in a minute */
      }
    };
    const timer = setInterval(() => void ask(), EVERY_MS);
    const back = () => {
      if (!document.hidden) void ask();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      gone = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [tab, since]);

  if (!count) return null;
  return (
    <button
      data-new-posts
      type="button"
      className="pop-in fixed left-1/2 top-[calc(env(safe-area-inset-top)+4.25rem)] z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-on-brand shadow-lg"
      onClick={() => {
        setCount(0);
        window.scrollTo({ top: 0, behavior: "smooth" });
        router.refresh();
      }}
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 19V5M6 11l6-6 6 6" />
      </svg>
      {t(count === 1 ? "1 new post" : "{count} new posts", { count })}
    </button>
  );
}
