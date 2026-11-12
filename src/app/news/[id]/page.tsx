// A newsroom's story, opened from Home's feed (components/news/story-card.tsx): what the publisher says it is about,
// the way to their article, and its Reliability with the reasons for it (lib/news). The News page that held these
// until 22 October 2026 is gone (the owner: "remove the news feature"); its stories are in Home's feed instead.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { NewsPicture } from "@/components/news/news-picture";
import { ShareButton } from "@/components/posts/share-button";
import { timeAgo } from "@/lib/site/format";
import { newsService } from "@/lib/news";
import { BLINDSPOT_WORDS } from "@/lib/news/reliability";
import type { ShownArticle } from "@/lib/news/types";
import { shareMeta } from "@/lib/site/share";

export const dynamic = "force-dynamic";

/** A web address from a publisher goes into a link only if it is one. */
const outward = (url: string) => (/^https?:\/\//i.test(url || "") ? url : null);

const storyOf = async (id: string): Promise<ShownArticle | null> => (/^[0-9a-f]{16}$/.test(id) ? newsService().article(id).catch(() => null) : null);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const story = await storyOf((await params).id);
  return story ? shareMeta({ title: story.title, description: story.description, picture: story.picture ? `/news/image/${story.id}` : null }) : { title: "Story" };
}

function Meta({ source, leanLabel, publishedAt, now }: { source: string; leanLabel: string | null; publishedAt: string; now: Date }) {
  const when = publishedAt ? new Date(publishedAt) : null;
  return (
    <p className="text-sm text-ink-soft">
      <span className="font-semibold text-ink">{source}</span>
      {leanLabel ? ` · ${leanLabel}` : ""}
      {when && !Number.isNaN(when.getTime()) ? ` · ${timeAgo(when, now)}` : ""}
    </p>
  );
}

export default async function StoryPage({ params }: { params: Promise<{ id: string }> }) {
  const story = await storyOf((await params).id);
  if (!story) notFound();
  const now = new Date();
  const source = story.source || story.domain;
  const link = outward(story.url);
  const { reliability } = story;

  return (
    // (the news, with its reliability: no Peeper on it, lib/peeper.ts)
    <article className="mx-auto max-w-2xl" data-serious>
      <p className="kicker">Newsroom report</p>
      <h1 className="headline mt-2 text-3xl">{story.title}</h1>
      <div className="mt-2"><Meta source={source} leanLabel={story.leanLabel} publishedAt={story.publishedAt} now={now} /></div>

      {story.picture ? (
        <figure className="mt-4">
          <NewsPicture id={story.id} className="max-h-96 w-full rounded-2xl bg-surface" />
          <figcaption className="mt-1 text-xs text-ink-soft">Picture: {source}</figcaption>
        </figure>
      ) : null}
      <p className={`mt-4 font-display text-lg ${story.summary ? "" : "text-ink-soft"}`}>{story.summary || "The publisher gave no summary of this article."}</p>
      {story.summary ? <p className="hint mt-2">The publisher&apos;s own summary.</p> : null}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {link ? <a href={link} target="_blank" rel="noopener noreferrer" className="button button-primary">Read it at {source}</a> : null}
        {link ? <Link href={`/new?${new URLSearchParams({ link, title: story.title })}`} className="button" data-acts>Report on it</Link> : null}
        <ShareButton
          path={`/news/${story.id}`}
          title={story.title}
          text={source}
          message={link ? `/messages/new?${new URLSearchParams({ url: link, title: story.title, source })}` : null}
        />
      </div>

      <section id="reliability" aria-labelledby="reliability-title" className="mt-8 scroll-mt-20 border-t border-rule pt-6">
        <h2 id="reliability-title" className="kicker">Reliability</h2>
        <p className="mt-2 flex flex-wrap items-baseline gap-3">
          {reliability.score !== null ? <span className={`font-mono text-4xl font-bold ${reliability.band === "strong" ? "text-brand-ink" : reliability.band === "weak" ? "text-[color:var(--disputed-ink)]" : ""}`}>{reliability.score}%</span> : null}
          <span className="text-lg font-semibold">{reliability.score !== null ? reliability.label : reliability.pending ? "Not scored yet" : `${reliability.label}: not scored`}</span>
        </p>
        <ul className="mt-3 list-disc space-y-1 pl-6">
          {reliability.reasons.map((reason, index) => (
            <li key={index}>{reason}</li>
          ))}
        </ul>
        {/* (one side reporting it and the other not: lib/news/reliability.ts) */}
        {reliability.blindspot ? <p className="mt-6 rounded-2xl bg-surface p-3 text-sm" data-blindspot={reliability.blindspot}>{BLINDSPOT_WORDS[reliability.blindspot]}</p> : null}
        {reliability.alsoReported.length ? (
          <div className="mt-6">
            <h3 className="kicker">Also reported by</h3>
            <ul className="mt-2 space-y-3">
              {reliability.alsoReported.map((other) => (
                <li key={other.url}>
                  <Meta source={other.source} leanLabel={other.leanLabel} publishedAt={other.publishedAt} now={now} />
                  {outward(other.url) ? <a href={outward(other.url)!} target="_blank" rel="noopener noreferrer" className="link">{other.title}</a> : <span>{other.title}</span>}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {reliability.how ? <p className="hint mt-6">{reliability.how}</p> : null}
        {reliability.score !== null ? <p className="hint mt-2">{reliability.note}</p> : null}
        <p className="mt-4 text-sm"><Link href="/help#news" className="link">How it works</Link></p>
      </section>
    </article>
  );
}
