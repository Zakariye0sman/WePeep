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
import { CalmNote } from "@/components/settings/calm";
import { SlowNote } from "@/components/feed/slow-note";
import { SignInOrGetApp } from "@/components/shell/app-only";
import { NewPosts } from "@/components/feed/new-posts";
import { MorePosts } from "@/components/feed/more-posts";
import { FeedSwipe } from "@/components/feed/feed-swipe";
import { storiesAmong } from "@/components/feed/stories-among";
import { moreOfHome } from "@/app/feed-actions";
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

/**
 * Home's tabs. (Following is the app's: nobody is signed in on the website, so it is not offered there.) What is near a
 * person is on Discover, as a map or a list, since 6 November 2026: Nearby was here too, the same news twice.
 */
const HOME_TABS = ["following", "breaking"] as const;
/** On the first page, the day's tip goes after this many posts. */
const TIP_AFTER = 2;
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
  // The newsrooms' stories among the posts of Breaking (components/feed/stories-among.tsx), fetched afresh after the page
  // is sent, when it is due.
  const { stories, between } = await storiesAmong(tab, result.posts.length, page, now);
  // (the day's tip, one a day and put away with a tap, as a card among the posts as the newsrooms' stories are: since
  // 7 November 2026, the owner, it is not above the feed; lib/site/literacy.ts)
  if (page === 0 && result.posts.length) {
    const at = Math.min(TIP_AFTER, result.posts.length) - 1;
    const tip = <LiteracyTip {...tipFor(now)} />;
    const there = between.get(at);
    between.set(at, there ? { key: `${there.key}-tip`, card: <><div className="mb-3 empty:hidden">{tip}</div>{there.card}</> } : { key: "tip", card: tip });
  }
  after(() => newsService().page("top").catch(() => undefined));
  const href = (to: HomeTab, toPage = 0) => `/?tab=${to}${toPage ? `&page=${toPage}` : ""}`;

  return (
    // (Breaking is breaking news: no Peeper on it, lib/peeper.ts)
    <div className="mx-auto max-w-3xl" data-compactable data-serious={tab === "breaking" ? "" : undefined}>
      <h1 className="sr-only">WePeep</h1>
      {query.account === "deleted" ? (
        <p role="status" className="card mb-4 p-4">{t("Your account and what you posted have been deleted. You are signed out.")}</p>
      ) : query.account === "paused" ? (
        <p role="status" className="card mb-4 p-4">{t("Your account is paused, and you are signed out on this device. Sign in again whenever you want to come back: everything will be as you left it.")}</p>
      ) : null}
      {unfinished ? (
        <p className="card mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
          <span>{t("Your account is not set up yet.")}</span>
          <Link href={stepHref("place", "/")} className="button button-small button-primary">{t("Finish setting up")}</Link>
        </p>
      ) : null}
      {/* (a serious warning for their own place, from the National Weather Service: it comes in on its own) */}
      {viewer ? <Suspense fallback={null}><WarningsAtHome userId={viewer.id} className="mb-3" /></Suspense> : null}
      <nav aria-label="Feeds" className="-mx-4 flex overflow-x-auto border-b border-rule px-4">
        {HOME_TABS.map((name) => (
          <Link key={name} href={href(name)} className={`tab ${TABS[name].appOnly ? "hidden app:inline-flex" : ""}`} aria-current={name === tab ? "page" : undefined}>
            {/* (Breaking's own red, as everywhere: the owner's spec, "red breaking") */}
            {name === "breaking" ? <span className="mr-2 inline-block h-2 w-2 rounded-full bg-[color:var(--breaking)] align-middle" aria-hidden="true" /> : null}
            {t(TABS[name].label)}
          </Link>
        ))}
      </nav>
      {/* (Listen: the reports here read aloud; Calm: no videos playing by themselves, upsetting pictures covered. Compact
          is in Settings and the daily briefing comes by email since 7 November 2026, the owner: they piled up above the
          first post) */}
      <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] [&>*]:shrink-0 [&>*]:whitespace-nowrap">
          <ListenButton items={result.posts.map((post) => ({ id: post.id, words: [labelWords(post.status, post.stance), `${postKind(post)}${post.location ? ` ${placeWord(post.type)} ${post.location.name}` : ""}`, post.headline, excerpt(post.body, 600)].filter(Boolean).join(". ") }))} />
          {tab === "following" ? <Link href="/tag/goodnews" className="button button-small"><RowIcon name="smile" className="h-4 w-4" />{t("Good news")}</Link> : null}
      </div>
      <CalmNote />
      <SlowNote />
      {/* (on Breaking: the events still developing, along the top) */}
      {tab === "breaking" && page === 0 ? <DevelopingEvents events={await developingEvents(now)} now={now} /> : null}

      {/* (a new post comes into Breaking and Following at the top: a button says so, on the first page of them) */}
      {page === 0 && !result.empty && (tab === "breaking" || tab === "following") ? <NewPosts key={now.toISOString()} tab={tab} since={now.toISOString()} /> : null}
      {/* (the other feed a swipe away, as on TikTok and X: components/feed/feed-swipe.tsx; the new one comes in from its side) */}
      <FeedSwipe tabs={HOME_TABS} current={tab}>
      <div key={tab} className="feed-enter mt-4">
        {result.empty === "sign-in" ? (
          <div className="card p-6">
            <p className="hidden app:block">{t("Sign in to follow people and places.")}</p>
            <p className="app:hidden">{t("In the app you can follow people and places.")}</p>
            <p className="mt-3 flex flex-wrap gap-3 app:hidden">
              <SignInOrGetApp returnTo={href(tab)} className="button button-primary" />
            </p>
          </div>
        ) : result.empty === "nothing-followed" ? (
          <>
            <EmptyState icon="friends" peeper="curious" action={{ href: "/search", label: t("Find people to follow"), acts: true }}>{t("You are not following anyone yet. Follow a reporter from their profile, or a place from its page.")}</EmptyState>
            {viewer ? <PeopleToFollow people={await peopleToFollow(viewer.id)} returnTo={href(tab)} /> : null}
          </>
        ) : (
          <PostList
            posts={result.posts}
            now={now}
            saved={saved}
            between={between}
            feed={tab}
            empty={t(tab === "breaking" ? "No reports in the last day. Report what you see with the camera." : "You're up to date: nothing new from the people and places you follow. Find more to follow on Discover or in Search.")}
            /* (Peeper on Following, all caught up; never on Breaking, which is breaking news: lib/peeper.ts) */
            emptyPeeper={tab === "breaking" ? undefined : "happy"}
            emptyIcon={tab === "breaking" ? "camera" : "friends"}
            emptyAction={tab === "breaking" ? { href: "/new", label: t("Be the first to report"), acts: true } : { href: "/search", label: t("Find more to follow"), acts: true }}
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
      </FeedSwipe>

      {/* (the pages after it come in as the reader scrolls, as in the feeds people know: components/feed/more-posts.tsx.
          A page opened by its own address keeps its way back and on.) */}
      {page === 0 && result.hasMore ? (
        <MorePosts key={now.toISOString()} loadAction={moreOfHome.bind(null, tab)} href={href(tab)} serious={tab === "breaking"} />
      ) : page > 0 ? (
        <nav aria-label="Pages" className="mt-6 flex justify-between">
          <Link href={href(tab, page - 1)} className="button">{t("Newer")}</Link>
          {result.hasMore ? <Link href={href(tab, page + 1)} className="button">{t("More")}</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
