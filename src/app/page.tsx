// Home: the feeds. Which posts appear, and in what order, is decided by evidence and time (lib/posts/ranking.ts).
//
// Since 22 October 2026 (the owner: Home "similar to facebook or tiktok with a twist ... you can scroll thru short form
// videos or news articles or local reports") the newsrooms' stories are in the feed too, among the posts: every
// STORY_EVERY posts on Breaking, one story, said plainly to be a newsroom's report (components/news/story-card.tsx).
// The News page they had of their own is gone. A short video tapped here opens the clips (components/clips/clip-feed.tsx).
//
// Home says each thing once (the owner's decision, 4 October 2026). The map is a place of its own, in the tabs, so it
// is not a tab here as well; no line under the tabs explains them (how ranking works is on "How it works").
//
// The tabs since 29 October 2026 (the owner's spec: "Replace 'Following / For You' with something like Following /
// Nearby / Breaking"): Following, the people and places followed, newest first; Nearby, the reader's own area, ranked by
// accuracy, relevance, recency and track record; Breaking, every new report in the order it came. Breaking is the one
// opened first. ("Most corroborated" made way for Nearby.)
import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { ListenButton } from "@/components/feed/listen";
import { DevelopingEvents } from "@/components/events/developing-events";
import { developingEvents } from "@/lib/events";
import { LiteracyTip } from "@/components/feed/literacy-tip";
import { tipFor } from "@/lib/site/literacy";
import { CalmNote, CalmToggle } from "@/components/settings/calm";
import { SignInOrGetApp } from "@/components/shell/app-only";
import { NewPosts } from "@/components/feed/new-posts";
import { StoryCard } from "@/components/news/story-card";
import { PeopleToFollow } from "@/components/search/people-to-follow";
import { PostList } from "@/components/posts/post-card";
import { EmptyState } from "@/components/shell/empty-state";
import { RowIcon } from "@/components/shell/row-icon";
import { db } from "@/lib/db";
import { newsService } from "@/lib/news";
import { stepHref } from "@/lib/accounts/onboarding";
import { feed } from "@/lib/posts/queries";
import { labelWords } from "@/lib/posts/labels";
import { excerpt, placeWord, postKind } from "@/lib/site/format";
import { savedAmong } from "@/lib/posts/saves";
import { Suspense } from "react";

import { WarningsAtHome } from "@/components/maps/official-warnings";
import { getViewer } from "@/lib/accounts/session";
import { peopleToFollow } from "@/lib/search/discovery";
import { serverT } from "@/lib/site/i18n-server";

export const dynamic = "force-dynamic";

/** On Breaking, a newsroom's story after every this many posts. */
const STORY_EVERY = 3;

/**
 * Home's tabs. (Following is the app's: nobody is signed in on the website, so it is not offered there.) What is near a
 * person is on Discover, as a map or a list, since 6 November 2026: Nearby was here too, the same news twice.
 */
const HOME_TABS = ["following", "breaking"] as const;
type HomeTab = (typeof HOME_TABS)[number];
const TABS: Record<HomeTab, { label: string; appOnly?: boolean }> = {
  following: { label: "Following", appOnly: true },
  breaking: { label: "Breaking" },
};

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const query = await searchParams;
  const asked = Array.isArray(query.tab) ? query.tab[0] : query.tab;
  // (Local used to be a tab here too: an old link to it goes to Discover, as the map of places is called now)
  if (asked === "local") redirect("/discover");
  // (and one to the tab Nearby took the place of; and to Nearby, which is Discover's list)
  if (asked === "corroborated") redirect("/?tab=breaking");
  if (asked === "nearby") redirect("/discover?view=list");
  const page = Math.max(0, Number(Array.isArray(query.page) ? query.page[0] : query.page) || 0);
  const viewer = await getViewer();
  const now = new Date();
  const t = await serverT();
  const me = viewer ? await db.user.findUnique({ where: { id: viewer.id }, select: { onboardedAt: true, defaultFeed: true } }) : null;
  // (with no tab asked for, the one they chose to open on: Settings, "Content and feed")
  const tab: HomeTab = HOME_TABS.includes(asked as HomeTab) ? (asked as HomeTab) : HOME_TABS.includes(me?.defaultFeed as HomeTab) ? (me!.defaultFeed as HomeTab) : "breaking";

  // (someone who left setting up part-way through is reminded, until they finish it or skip the rest)
  const unfinished = viewer ? !me?.onboardedAt : false;
  const result = await feed({ tab, viewerId: viewer?.id, page, now });
  const saved = await savedAmong(viewer?.id, result.posts.map((post) => post.id));
  // The newsrooms' stories among the posts of Breaking: what was last fetched (Home never waits on a newsroom, and shows
  // nothing rather than a stand-in), each page its own few. Fetched afresh after the page is sent, when it is due.
  // (with no posts on the page, the stories alone, a screenful of them)
  const each = result.posts.length ? Math.ceil(result.posts.length / STORY_EVERY) : 6;
  const stories = tab === "breaking" ? ((await newsService().headlines(each * (page + 1)).catch(() => ({ headlines: [] }))).headlines.slice(each * page)) : [];
  after(() => newsService().page("top").catch(() => undefined));
  const between = new Map(stories.map((story, at) => [Math.min(result.posts.length, (at + 1) * STORY_EVERY) - 1, { key: `story-${story.id}`, card: <StoryCard story={story} now={now} /> }]));
  const href = (to: HomeTab, toPage = 0) => `/?tab=${to}${toPage ? `&page=${toPage}` : ""}`;

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="sr-only">WePeop</h1>
      {query.account === "deleted" ? (
        <p role="status" className="card mb-4 p-4">Your account and what you posted have been deleted. You are signed out.</p>
      ) : query.account === "paused" ? (
        <p role="status" className="card mb-4 p-4">Your account is paused, and you are signed out on this device. Sign in again whenever you want to come back: everything will be as you left it.</p>
      ) : null}
      {unfinished ? (
        <p className="card mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
          <span>Your account is not set up yet.</span>
          <Link href={stepHref("place", "/")} className="button button-small button-primary">Finish setting up</Link>
        </p>
      ) : null}
      {/* (a serious warning for their own place, from the National Weather Service: it comes in on its own) */}
      {viewer ? <Suspense fallback={null}><WarningsAtHome userId={viewer.id} className="mb-3" /></Suspense> : null}
      <nav aria-label="Feeds" className="-mx-4 flex overflow-x-auto border-b border-rule px-4">
        {HOME_TABS.map((name) => (
          <Link key={name} href={href(name)} className={`tab ${TABS[name].appOnly ? "hidden app:inline-flex" : ""}`} aria-current={name === tab ? "page" : undefined}>
            {/* (Breaking's own red, as everywhere: the owner's spec, "red breaking") */}
            {name === "breaking" ? <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[color:var(--breaking)] align-middle" aria-hidden="true" /> : null}
            {t(TABS[name].label)}
          </Link>
        ))}
      </nav>
      {/* (Listen: the reports here read aloud; Calm: no videos playing by themselves, upsetting pictures covered) */}
      <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] [&>*]:shrink-0 [&>*]:whitespace-nowrap">
          <ListenButton items={result.posts.map((post) => ({ id: post.id, words: [labelWords(post.status, post.stance), `${postKind(post)}${post.location ? ` ${placeWord(post.type)} ${post.location.name}` : ""}`, post.headline, excerpt(post.body, 600)].filter(Boolean).join(". ") }))} />
          <CalmToggle look="button" />
          <Link href="/briefing" className="button button-small"><RowIcon name="sun" className="h-4 w-4" />Daily briefing</Link>
          {tab === "following" ? <Link href="/tag/goodnews" className="button button-small"><RowIcon name="smile" className="h-4 w-4" />Good news</Link> : null}
      </div>
      <CalmNote />
      {/* (on Breaking: the events still developing, along the top) */}
      {tab === "breaking" && page === 0 ? <DevelopingEvents events={await developingEvents(now)} now={now} /> : null}
      {/* (one a day, put away with a tap: lib/site/literacy.ts) */}
      {page === 0 ? <LiteracyTip {...tipFor(now)} /> : null}

      {/* (a new post comes into Breaking and Following at the top: a button says so, on the first page of them) */}
      {page === 0 && !result.empty && (tab === "breaking" || tab === "following") ? <NewPosts key={now.toISOString()} tab={tab} since={now.toISOString()} /> : null}
      <div className="mt-4">
        {result.empty === "sign-in" ? (
          <div className="card p-6">
            <p className="hidden app:block">Sign in to follow people and places.</p>
            <p className="app:hidden">In the app you can follow people and places.</p>
            <p className="mt-3 flex flex-wrap gap-3 app:hidden">
              <SignInOrGetApp returnTo={href(tab)} className="button button-primary" />
            </p>
          </div>
        ) : result.empty === "nothing-followed" ? (
          <>
            <EmptyState icon="friends">You are not following anyone yet. Follow a reporter from their profile, or a place from its page.</EmptyState>
            {viewer ? <PeopleToFollow people={await peopleToFollow(viewer.id)} returnTo={href(tab)} /> : null}
          </>
        ) : (
          <PostList
            posts={result.posts}
            now={now}
            saved={saved}
            between={between}
            empty={
              tab === "breaking" ? (
                <>No one has posted yet<span className="hidden app:inline">. <Link href="/new" className="link">Be the first to report</Link></span>.</>
              ) : (
                "Nothing here yet."
              )
            }
          />
        )}
        {result.posts.length === 0 && stories.length ? (
          <ol className="mt-3 space-y-3" aria-label="From the newsrooms">
            {stories.map((story) => (
              <li key={story.id}><StoryCard story={story} now={now} /></li>
            ))}
          </ol>
        ) : null}
      </div>

      {page > 0 || result.hasMore ? (
        <nav aria-label="Pages" className="mt-6 flex justify-between">
          {page > 0 ? <Link href={href(tab, page - 1)} className="button">Newer</Link> : <span />}
          {result.hasMore ? <Link href={href(tab, page + 1)} className="button">More</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
