// Home: the feeds. Which posts appear, and in what order, is decided by evidence and time (lib/ranking.ts).
//
// Home says each thing once (the owner's decision, 4 October 2026). Local and Clips are places of their own, in the
// menu and in the app's tabs, so they are not tabs here as well; no line under the tabs explains them (how ranking
// works is on "How it works"); and "Get the app" is in the bar, not repeated down the page.
import Link from "next/link";
import { redirect } from "next/navigation";

import { SignInOrGetApp } from "@/components/app-only";
import { NewsPicture } from "@/components/news/news-picture";
import { NewPosts } from "@/components/new-posts";
import { NewsScore, scoreWords } from "@/components/news/news-score";
import { PeopleToFollow } from "@/components/people-to-follow";
import { PostList } from "@/components/post-card";
import { db } from "@/lib/db";
import { newsService } from "@/lib/news";
import { stepHref } from "@/lib/onboarding";
import { feed } from "@/lib/posts/queries";
import { savedAmong } from "@/lib/saves";
import { getViewer } from "@/lib/session";
import { peopleToFollow } from "@/lib/discovery";

export const dynamic = "force-dynamic";

/** Home's tabs. ("Following" is the app's: nobody is signed in on the website, so it is not offered there.) */
const HOME_TABS = ["breaking", "corroborated", "following"] as const;
type HomeTab = (typeof HOME_TABS)[number];
const TABS: Record<HomeTab, { label: string; appOnly?: boolean }> = {
  breaking: { label: "Breaking" },
  corroborated: { label: "Most corroborated" },
  following: { label: "Following", appOnly: true },
};

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const query = await searchParams;
  const asked = Array.isArray(query.tab) ? query.tab[0] : query.tab;
  // (Local used to be a tab here too: an old link to it goes to Discover, as the map of places is called now)
  if (asked === "local") redirect("/discover");
  const tab: HomeTab = HOME_TABS.includes(asked as HomeTab) ? (asked as HomeTab) : "breaking";
  const page = Math.max(0, Number(Array.isArray(query.page) ? query.page[0] : query.page) || 0);
  const viewer = await getViewer();
  const now = new Date();

  // (someone who left setting up part-way through is reminded, until they finish it or skip the rest)
  const unfinished = viewer ? !(await db.user.findUnique({ where: { id: viewer.id }, select: { onboardedAt: true } }))?.onboardedAt : false;
  const result = await feed({ tab, viewerId: viewer?.id, page, now });
  const saved = await savedAmong(viewer?.id, result.posts.map((post) => post.id));
  // (what the News page last fetched: Home never waits on a newsroom, and shows nothing rather than a stand-in)
  const news = await newsService().headlines().catch(() => ({ headlines: [], scoring: false }));
  const href = (to: HomeTab, toPage = 0) => `/?tab=${to}${toPage ? `&page=${toPage}` : ""}`;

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
          <Link href={stepHref("profile", "/")} className="button button-small button-primary">Finish setting up</Link>
        </p>
      ) : null}
      <nav aria-label="Feeds" className="-mx-4 flex overflow-x-auto border-b border-rule px-4">
        {HOME_TABS.map((name) => (
          <Link key={name} href={href(name)} className={`tab ${TABS[name].appOnly ? "hidden app:inline-flex" : ""}`} aria-current={name === tab ? "page" : undefined}>
            {TABS[name].label}
          </Link>
        ))}
      </nav>

      {/* (a new post comes into Breaking and Following at the top: a button says so, on the first page of them) */}
      {page === 0 && !result.empty && (tab === "breaking" || tab === "following") ? <NewPosts key={now.toISOString()} tab={tab} since={now.toISOString()} /> : null}
      <div className="mt-4">
        {result.empty === "sign-in" ? (
          <div className="card p-6">
            <p className="hidden app:block">Sign in to follow people and places.</p>
            <p className="app:hidden">In the app you can follow people and places.</p>
            <p className="mt-3 flex flex-wrap gap-3">
              <SignInOrGetApp returnTo={href(tab)} className="button button-primary" />
            </p>
          </div>
        ) : result.empty === "nothing-followed" ? (
          <>
            <div className="card p-6 text-ink-soft">You are not following anyone yet. Follow a reporter from their profile, or a place from its page.</div>
            {viewer ? <PeopleToFollow people={await peopleToFollow(viewer.id)} returnTo={href(tab)} /> : null}
          </>
        ) : (
          <PostList
            posts={result.posts}
            now={now}
            saved={saved}
            empty={
              tab === "breaking" ? (
                <>Nothing has been reported yet<span className="hidden app:inline">. <Link href="/new" className="link">Be the first to report</Link></span>.</>
              ) : tab === "corroborated" ? (
                "No post has enough independent evidence behind its claims yet."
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
        News from the newsrooms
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
