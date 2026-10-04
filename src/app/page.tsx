// Home: the feeds. Which posts appear, and in what order, is decided by evidence and time (lib/ranking.ts) -- each tab
// says in one line how it is ordered.
import Link from "next/link";

import { setHomePlaceAction } from "@/app/actions";
import { SignInOrGetApp } from "@/components/app-only";
import { NewsPicture } from "@/components/news/news-picture";
import { NewsScore, scoreWords } from "@/components/news/news-score";
import { PostList } from "@/components/post-card";
import { db } from "@/lib/db";
import { newsService } from "@/lib/news";
import { stepHref } from "@/lib/onboarding";
import { feed, FEED_TABS, type FeedTab } from "@/lib/posts/queries";
import { getViewer } from "@/lib/session";

export const dynamic = "force-dynamic";

const TABS: Record<FeedTab, { label: string; how: string }> = {
  breaking: { label: "Breaking", how: "The newest reports. A report fades as it ages; among reports of the same age, the better evidenced one is higher." },
  local: { label: "Local", how: "Reports from your place, recent first, better evidenced above worse." },
  corroborated: { label: "Most corroborated", how: "Posts whose claims have the strongest independent evidence, strongest first. Likes and replies do not count." },
  debate: { label: "Debate", how: "Arguments, ordered by the evidence behind their claims. Likes and replies do not count." },
  following: { label: "Following", how: "Everything from the people, places and topics you follow, newest first." },
};

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const query = await searchParams;
  const asked = Array.isArray(query.tab) ? query.tab[0] : query.tab;
  const tab: FeedTab = FEED_TABS.includes(asked as FeedTab) ? (asked as FeedTab) : "breaking";
  const page = Math.max(0, Number(Array.isArray(query.page) ? query.page[0] : query.page) || 0);
  const viewer = await getViewer();
  const now = new Date();

  // (someone who left setting up part-way through is reminded, until they finish it or skip the rest)
  const unfinished = viewer ? !(await db.user.findUnique({ where: { id: viewer.id }, select: { onboardedAt: true } }))?.onboardedAt : false;
  const home = viewer && tab === "local" ? await db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { id: true, slug: true, name: true } } } }) : null;
  const place = home?.homeLocation ?? null;
  const result = await feed({ tab, viewerId: viewer?.id, placeId: place?.id, page, now });
  // (what the News page last fetched: Home never waits on a newsroom, and shows nothing rather than a stand-in)
  const news = await newsService().headlines().catch(() => ({ headlines: [], scoring: false }));
  const href = (to: FeedTab, toPage = 0) => `/?tab=${to}${toPage ? `&page=${toPage}` : ""}`;

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,48rem)_minmax(0,18rem)]">
    <div className="min-w-0">
      <h1 className="sr-only">Prosophic</h1>
      {query.account === "deleted" ? (
        <p role="status" className="card mb-4 p-4">Your account and what you posted have been deleted. You are signed out.</p>
      ) : null}
      {unfinished ? (
        <p className="card mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
          <span>Finish setting up your account: your place, staying safe, and what to follow. It takes a minute.</span>
          <Link href={stepHref("place", "/")} className="button button-small button-primary">Finish setting up</Link>
        </p>
      ) : null}
      <nav aria-label="Feeds" className="-mx-4 flex overflow-x-auto border-b border-rule px-4">
        {FEED_TABS.map((name) => (
          <Link key={name} href={href(name)} className="tab" aria-current={name === tab ? "page" : undefined}>
            {TABS[name].label}
          </Link>
        ))}
      </nav>
      <p className="hint mt-3">
        {TABS[tab].how}{" "}
        <Link href="/how-it-works#ranking" className="link">How ranking works</Link>
      </p>

      {tab === "local" && place ? (
        <p className="mt-3 text-sm">
          Showing <Link href={`/local/${place.slug}`} className="link">{place.name}</Link>. <Link href="/local" className="link">Other places</Link>
        </p>
      ) : null}

      <div className="mt-4">
        {result.empty === "sign-in" ? (
          <div className="card p-6">
            <p className="hidden app:block">{tab === "local" ? "Sign in to choose your place, or browse every place." : "Sign in to follow people, places and topics."}</p>
            <p className="app:hidden">{tab === "local" ? "In the app you can choose your place. Here you can browse every place." : "In the app you can follow people, places and topics."}</p>
            <p className="mt-3 flex flex-wrap gap-3">
              <SignInOrGetApp returnTo={href(tab)} className="button button-primary" />
              {tab === "local" ? <Link href="/local" className="button">Browse places</Link> : null}
            </p>
          </div>
        ) : result.empty === "no-place" ? (
          <form action={setHomePlaceAction} className="card p-6" data-acts>
            <input type="hidden" name="returnTo" value={href("local")} />
            <label htmlFor="place" className="label">Which town, city or neighbourhood is yours?</label>
            <input id="place" name="place" required maxLength={80} className="field" autoComplete="address-level2" />
            <p className="hint mt-1">Only the name of the place is kept. Your position is never asked for here.</p>
            <p className="mt-3 flex flex-wrap gap-3">
              <button type="submit" className="button button-primary">Show my place</button>
              <Link href="/local" className="button">Browse places</Link>
            </p>
          </form>
        ) : result.empty === "nothing-followed" ? (
          <div className="card p-6 text-ink-soft">You are not following anyone yet. Follow a reporter from their profile, a place from its page, or a topic from Debate.</div>
        ) : (
          <PostList
            posts={result.posts}
            now={now}
            empty={
              tab === "breaking" ? (
                <>Nothing has been reported yet. <Link href="/new" className="link hidden app:inline">Be the first to report</Link><Link href="/app" className="link app:hidden">Get the app to be the first to report</Link>.</>
              ) : tab === "corroborated" ? (
                "No post has enough independent evidence behind its claims yet."
              ) : tab === "debate" ? (
                <>No debate has started yet. <Link href="/new?type=DEBATE" className="link hidden app:inline">Start one</Link><Link href="/app" className="link app:hidden">Get the app to start one</Link>.</>
              ) : (
                "Nothing here yet."
              )
            }
          />
        )}
      </div>

      {page > 0 || result.hasMore ? (
        <nav aria-label="Pages" className="mt-6 flex justify-between">
          {page > 0 ? <Link href={href(tab, page - 1)} className="button">Newer</Link> : <span />}
          {result.hasMore ? <Link href={href(tab, page + 1)} className="button">More</Link> : <span />}
        </nav>
      ) : null}
    </div>

    <aside aria-labelledby="home-news" className="lg:sticky lg:top-20 lg:self-start">
      <h2 id="home-news" className="kicker border-b-2 border-ink pb-2">
        <Link href="/news" className="hover:text-ink">News from the newsrooms</Link>
      </h2>
      {news.headlines.length ? (
        <ul>
          {news.headlines.map((headline) => (
            <li key={headline.id} className="border-b border-rule py-3">
              <Link href={`/news?read=${headline.id}`} className="flex gap-3 hover:underline">
                <span className="headline min-w-0 flex-1 text-base">{headline.title}</span>
                {headline.picture ? <NewsPicture id={headline.id} frame="shrink-0" className="h-16 w-20 rounded-md border border-rule" /> : null}
              </Link>
              <p className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs text-ink-soft">
                  {headline.source}
                  {headline.leanLabel ? ` · ${headline.leanLabel}` : ""}
                </span>
                <Link href={`/news?read=${headline.id}&show=score`} aria-label={`${scoreWords(headline.reliability)}. Why?`} className="rounded-full">
                  <NewsScore reliability={headline.reliability} />
                </Link>
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-3 text-sm text-ink-soft">Headlines from outlets on the left, the right and in between, each with a reliability score and the reasons for it.</p>
      )}
      <p className="mt-3"><Link href="/news" className="link text-sm">All the news</Link></p>
    </aside>
    </div>
  );
}
