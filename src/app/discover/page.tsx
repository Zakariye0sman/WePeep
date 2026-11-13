// Discover: the news near a person, on the map (the owner, 6 November 2026: Home's Nearby tab and this map showed the
// same thing twice; one screen).
//   - The map (components/maps/news-map.tsx; the map redesign, docs/plans/map.md): each post a mark at the centre of its
//     place, never where anyone stood, unless its reporter shared that for the post (lib/places/shown-spot.ts); marks
//     grouped by the server for the zoom, in layers, with the list of what is in view under it, which is the list (the
//     owner's map spec, 12 November 2026: it "replaces the separate List view button"). Opened from a gathering's
//     "Show on the map" (?gathering=), it starts at where that gathering's post is shown.
//   - The whole list of what is reported around their own place, near first (?view=list: where Home's old Nearby tab
//     goes; lib/posts/queries.ts, "nearby"), with the reporters most trusted there, and "What's happening?" to ask the
//     people near it.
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
import { shownSpot } from "@/lib/places/shown-spot";
import { placeShown } from "@/lib/posts/anonymous";
import { feed } from "@/lib/posts/queries";
import { savedAmong } from "@/lib/posts/saves";
import { serverT } from "@/lib/site/i18n-server";
import { reportersNear } from "@/lib/social/directory";

export const metadata: Metadata = { title: "Discover", description: "A map of what has been reported, place by place." };
export const dynamic = "force-dynamic";

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** How far around a gathering the map opens, in kilometres: its street. */
const GATHERING_RADIUS_KM = 0.6;

/**
 * Where a gathering's post is shown on the map (its own spot, as everywhere: lib/places/shown-spot.ts; or its place's
 * middle), for "Show on the map"; with its place's name, or null when it has no spot that may be shown yet.
 */
async function gatheringSpot(eventId: string, now: Date) {
  const post = await db.post.findFirst({
    where: { AND: [{ event: { id: eventId }, removedAt: null, parentId: null }, placeShown(now)] },
    select: { anonymous: true, preciseLocationOptIn: true, preciseLatitude: true, preciseLongitude: true, spotCheckedAt: true, spotWidened: true, event: { select: { place: true } }, location: { select: { latitude: true, longitude: true } } },
  });
  if (!post) return null;
  const spot = shownSpot(post)?.position ?? (post.location?.latitude != null && post.location.longitude != null ? { latitude: post.location.latitude, longitude: post.location.longitude } : null);
  return { spot, place: post.event?.place ?? null };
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
        <Link href="/discover" className="button button-small">{t("Show the map")}</Link>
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
  const now = new Date();
  const asked = one(query.gathering);
  const [news, off, me, follows, gathering] = await Promise.all([
    mapNews(),
    placesOffTheMap(),
    // a person's own place is where the map starts (in the app: nobody is signed in on the website)
    viewer ? db.user.findUnique({ where: { id: viewer.id }, select: { nearbyRadiusKm: true, homeLocation: { select: { slug: true, name: true, latitude: true, longitude: true } } } }) : null,
    // (the places they watch, theirs alone: opened in the list, their reach is ringed on the map)
    viewer ? db.follow.findMany({ where: { followerId: viewer.id, locationId: { not: null } }, select: { location: { select: { slug: true, name: true, latitude: true, longitude: true } } }, take: 100 }) : [],
    asked ? gatheringSpot(asked, now) : null,
  ]);
  const mine = me?.homeLocation ?? null;
  const home = mine && mine.latitude !== null && mine.longitude !== null ? { latitude: mine.latitude, longitude: mine.longitude } : null;
  // (their own place first, then those they watch; one with no spot on the map yet is a link to its page)
  const watched = [
    ...(mine ? [{ slug: mine.slug, name: mine.name, latitude: mine.latitude, longitude: mine.longitude, own: true }] : []),
    ...follows.flatMap(({ location }) => (location && location.slug !== mine?.slug ? [{ slug: location.slug, name: location.name, latitude: location.latitude, longitude: location.longitude }] : [])),
  ];
  const start = gathering?.spot ? { ...gathering.spot, radiusKm: GATHERING_RADIUS_KM } : startView(news, home);
  const missing = asked && !gathering?.spot ? (gathering?.place ?? t("That place")) : null;
  const unplaced = off.map((place) => ({ slug: place.slug, name: place.name }));
  return (
    <div>
      <h1 className="sr-only">Discover</h1>
      {start ? (
        <NewsMap label="Map of the news" start={start} watched={watched} reachKm={me?.nearbyRadiusKm ?? 5} unplaced={unplaced} missing={missing} signedIn={Boolean(viewer)} />
      ) : (
        <>
          {mine ? (
            <p className="text-sm">
              {t("Your place:")} <Link href={`/discover/${mine.slug}`} className="link">{mine.name}</Link>
            </p>
          ) : null}
          {off.length ? (
            <p className="mt-2 text-sm text-ink-soft" data-map-unplaced>
              {t("Not on the map yet:")}{" "}
              {off.map((place, index) => (
                <span key={place.slug}>
                  {index ? ", " : ""}
                  <Link href={`/discover/${place.slug}`} className="link">{place.name}</Link>
                </span>
              ))}
            </p>
          ) : null}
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
