// Discover: the news near a person, as a map or as a list (the owner, 6 November 2026: Home's Nearby tab and this map
// showed the same thing twice; one screen, Map or List, ?view=list).
//   - The map (components/maps/news-map.tsx; the map redesign, docs/plans/map.md): each post a mark at the centre of its
//     place, never where anyone stood, unless its reporter shared that for the post (lib/places/shown-spot.ts); marks
//     grouped by the server for the zoom, in layers, with the list of what is in view under it.
//   - The list: what is reported around their own place, near first (lib/posts/queries.ts, "nearby"), with the reporters
//     most trusted there, and "What's happening?" to ask the people near it.
import type { Metadata } from "next";
import Link from "next/link";

import { setHomePlaceAction } from "@/app/actions";
import { PlaceField } from "@/components/accounts/place-field";
import { NewsMap } from "@/components/maps/news-map";
import { PostList } from "@/components/posts/post-card";
import { MorePosts } from "@/components/feed/more-posts";
import { moreNearby } from "@/app/feed-actions";
import { SignInOrGetApp } from "@/components/shell/app-only";
import { db } from "@/lib/db";
import { mapNews, placesOffTheMap } from "@/lib/places/map-news";
import { startView } from "@/lib/places/news-map";
import { knownPlaceNames } from "@/lib/places/home";
import { getViewer } from "@/lib/accounts/session";
import { feed } from "@/lib/posts/queries";
import { savedAmong } from "@/lib/posts/saves";
import { serverT } from "@/lib/site/i18n-server";
import { reportersNear } from "@/lib/social/directory";

export const metadata: Metadata = { title: "Discover", description: "A map of what has been reported, place by place." };
export const dynamic = "force-dynamic";

const chip = "rounded-full border border-rule bg-paper px-3 py-2 text-sm shadow-md";

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** Map or List, the one in use marked. */
async function Views({ list }: { list: boolean }) {
  const t = await serverT();
  return (
    <nav aria-label="Show the news as" className="flex gap-1 rounded-full border border-rule bg-paper p-1 shadow-md" data-discover-views>
      <Link href="/discover" className={`rounded-full px-3 py-1 text-sm font-semibold ${list ? "text-ink-soft" : "bg-brand text-on-brand"}`} aria-current={list ? undefined : "page"}>{t("Map")}</Link>
      <Link href="/discover?view=list" className={`rounded-full px-3 py-1 text-sm font-semibold ${list ? "bg-brand text-on-brand" : "text-ink-soft"}`} aria-current={list ? "page" : undefined}>{t("List")}</Link>
    </nav>
  );
}

/** The list: what is reported around their place, as Home's Nearby tab had it. */
async function NearbyList({ viewerId, page }: { viewerId: string | null; page: number }) {
  const now = new Date();
  const t = await serverT();
  const result = await feed({ tab: "nearby", viewerId, page, now });
  const saved = await savedAmong(viewerId, result.posts.map((post) => post.id));
  const homePlace = viewerId ? (await db.user.findUnique({ where: { id: viewerId }, select: { homeLocationId: true } }))?.homeLocationId : null;
  // (the reporters most trusted near them: lib/social/directory.ts, never who posts most)
  const featured = homePlace && page === 0 ? (await reportersNear(homePlace, viewerId, now)).filter((one) => one.verified > 0).slice(0, 3) : [];
  const here = (toPage = 0) => `/discover?view=list${toPage ? `&page=${toPage}` : ""}`;
  return (
    <div className="mx-auto max-w-3xl" data-compactable>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Views list />
        <Link href="/requests#ask" className="button button-small" data-acts>{t("What's happening?")}</Link>
      </div>
      {featured.length ? (
        <aside className="card mt-4 p-3 text-sm" aria-label="Reporters near you" data-featured>
          <p className="kicker">{t("Reporters near you")}</p>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {featured.map((person) => <li key={person.id}><Link href={`/u/${person.username}`} className="font-semibold hover:underline">{person.displayName || `@${person.username}`}</Link> <span className="text-ink-soft">{t(person.verified === 1 ? "{count} verified report" : "{count} verified reports", { count: person.verified })}</span></li>)}
          </ul>
        </aside>
      ) : null}
      <div className="mt-4">
        {result.empty === "sign-in" ? (
          <div className="card p-6">
            <p className="hidden app:block">{t("Sign in to see what is reported around your place.")}</p>
            <p className="app:hidden">{t("In the app you can see what is reported around your place.")}</p>
            <p className="mt-3 flex flex-wrap gap-3 app:hidden">
              <SignInOrGetApp returnTo={here()} className="button button-primary" />
            </p>
          </div>
        ) : result.empty === "no-place" ? (
          <div className="card p-6">
            <p>{t("The list shows what is reported around your place. Choose it first.")}</p>
            <form action={setHomePlaceAction} className="mt-3 space-y-3" data-acts>
              <input type="hidden" name="returnTo" value={here()} />
              <PlaceField id="nearby-place" label={t("Your place")} places={await knownPlaceNames()} hint={t("A town, city or neighbourhood. Only its name is kept.")} />
              <button type="submit" className="button button-primary">{t("Show what is nearby")}</button>
            </form>
          </div>
        ) : (
          <PostList posts={result.posts} now={now} saved={saved} feed="nearby" emptyPeeper="curious" empty={result.place ? t("Nothing has been reported around {place} lately.", { place: result.place }) : t("Nothing has been reported around your place lately.")} emptyIcon="pin" emptyAction={{ href: "/new", label: t("Report something"), acts: true }} />
        )}
      </div>
      {/* (the pages after it come in as the reader scrolls: components/feed/more-posts.tsx) */}
      {page === 0 && result.hasMore ? (
        <MorePosts key={now.toISOString()} loadAction={moreNearby} href={here()} />
      ) : page > 0 ? (
        <nav aria-label="Pages" className="mt-6 flex justify-between">
          <Link href={here(page - 1)} className="button">{t("Newer")}</Link>
          {result.hasMore ? <Link href={here(page + 1)} className="button">{t("More")}</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}

export default async function LocalPage({ searchParams }: PageProps<"/discover">) {
  const query = await searchParams;
  const viewer = await getViewer();
  const t = await serverT();
  if (one(query.view) === "list") return <NearbyList viewerId={viewer?.id ?? null} page={Math.max(0, Number(one(query.page)) || 0)} />;
  const [news, off, me, follows] = await Promise.all([
    mapNews(),
    placesOffTheMap(),
    // a person's own place is where the map starts (in the app: nobody is signed in on the website)
    viewer ? db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { slug: true, name: true, latitude: true, longitude: true } } } }) : null,
    // (the places they watch: a layer of the map, theirs alone)
    viewer ? db.follow.findMany({ where: { followerId: viewer.id, locationId: { not: null } }, select: { location: { select: { slug: true, name: true, latitude: true, longitude: true } } }, take: 100 }) : [],
  ]);
  const watched = follows.flatMap(({ location }) => (location && location.latitude !== null && location.longitude !== null ? [{ slug: location.slug, name: location.name, latitude: location.latitude, longitude: location.longitude }] : []));
  const mine = me?.homeLocation ?? null;
  const home = mine && mine.latitude !== null && mine.longitude !== null ? { latitude: mine.latitude, longitude: mine.longitude } : null;
  /** The person's own place, and the places that have no position on the map (yet): they are still a touch away. */
  const places = (
    <>
      <Views list={false} />
      {mine ? (
        <p className={chip} data-acts>
          {t("Your place:")} <Link href={`/discover/${mine.slug}`} className="link">{mine.name}</Link>
        </p>
      ) : null}
      {off.length ? (
        <p className={chip}>
          {t("Not on the map yet:")}{" "}
          {off.map((place, index) => (
            <span key={place.slug}>
              {index ? ", " : ""}
              <Link href={`/discover/${place.slug}`} className="link">{place.name}</Link>
            </span>
          ))}
        </p>
      ) : null}
    </>
  );
  const drawn = news.length > 0 || home !== null;
  return (
    <div>
      <h1 className="sr-only">Discover</h1>
      {drawn ? (
        <NewsMap label="Map of the news" start={startView(news, home)} above={places} watched={watched} signedIn={Boolean(viewer)} />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">{places}</div>
          {off.length ? null : (
            <div className="card mt-6 p-6 text-ink-soft">
              {t("Nothing has been reported from anywhere yet.")} <Link href="/new?type=LOCAL_ISSUE" className="link hidden app:inline">{t("Report a local issue")}</Link><Link href="/app" className="link app:hidden">{t("Get the app to report a local issue")}</Link>.
            </div>
          )}
        </>
      )}
    </div>
  );
}
