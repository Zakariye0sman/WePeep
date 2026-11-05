// A newsroom's story among the posts of Home's feed (the owner, 22 October 2026: the News page is gone, and Home is
// where "you can scroll thru short form videos or news articles or local reports"). Said plainly to be a newsroom's
// report, with its outlet, the outlet's lean, and the Reliability the AI gave it, so that it is never taken for an
// eyewitness's post or the other way round. Its picture, title and score open it on its own page (app/news/[id]).
import Link from "next/link";

import { NewsPicture } from "@/components/news/news-picture";
import { NewsScore, scoreWords } from "@/components/news/news-score";
import { excerpt, timeAgo } from "@/lib/site/format";
import type { Headline } from "@/lib/news/types";

export function StoryCard({ story, now }: { story: Headline; now: Date }) {
  const when = story.publishedAt ? new Date(story.publishedAt) : null;
  return (
    <article className="card overflow-hidden" data-story={story.id}>
      {story.picture ? (
        <Link href={`/news/${story.id}`} tabIndex={-1} aria-hidden="true" className="block">
          <NewsPicture id={story.id} className="aspect-[16/9] w-full" />
        </Link>
      ) : null}
      <div className="p-4">
        <p className="kicker flex items-center gap-1.5">
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 5h13v14H6a2 2 0 0 1-2-2z" />
            <path d="M17 9h3v8a2 2 0 0 1-2 2" />
            <path d="M8 9h5M8 13h5M8 16h3" />
          </svg>
          Newsroom report
        </p>
        <h2 className="headline mt-2 text-xl">
          <Link href={`/news/${story.id}`} className="hover:underline">{story.title}</Link>
        </h2>
        {story.description ? <p className="mt-1 text-ink-soft">{excerpt(story.description, 200)}</p> : null}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-ink-soft">
            <span className="font-semibold text-ink">{story.source}</span>
            {story.leanLabel ? ` · ${story.leanLabel}` : ""}
            {when && !Number.isNaN(when.getTime()) ? ` · ${timeAgo(when, now)}` : ""}
            {/* (one side reporting it and the other not: what it means is on its page, lib/news/reliability.ts) */}
            {story.reliability.blindspot ? (
              <>
                {" · "}
                <Link href={`/news/${story.id}#reliability`} className="font-semibold text-ink hover:underline" data-blindspot={story.reliability.blindspot}>
                  Blindspot: only {story.reliability.blindspot}-leaning outlets so far
                </Link>
              </>
            ) : null}
          </p>
          <Link href={`/news/${story.id}#reliability`} aria-label={`${scoreWords(story.reliability)}. Why?`} className="rounded-full">
            <NewsScore reliability={story.reliability} />
          </Link>
        </div>
      </div>
    </article>
  );
}
