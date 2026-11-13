// Discover: the news near a person, on the map (the owner, 6 November 2026: Home's Nearby tab and this map showed the
// same thing twice; one screen).
//   - The map (components/maps/news-map.tsx; the map redesign, docs/plans/map.md): each post a mark at the centre of its
//     place, never where anyone stood, unless its reporter shared that for the post (lib/places/shown-spot.ts); marks
//     grouped by the server for the zoom, in layers, with the list of what is in view under it, which is the list (the
//     owner's map spec, 12 November 2026: it "replaces the separate List view button"). Opened from a gathering's
//     "Show on the map" (?gathering=), it starts at where that gathering's post is shown.
//   - The separate list it had (?view=list) is gone (the owner, 13 November 2026): the map's own list does its work, and
//     the reporters most trusted near a place are on its page. An old link to it arrives here.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { NewsMap } from "@/components/maps/news-map";
import { db } from "@/lib/db";
import { mapNews, placesOffTheMap } from "@/lib/places/map-news";
import { startView } from "@/lib/places/news-map";
import { getViewer } from "@/lib/accounts/session";
import { shownSpot } from "@/lib/places/shown-spot";
import { placeShown } from "@/lib/posts/anonymous";
import { serverT } from "@/lib/site/i18n-server";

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
export default async function LocalPage({ searchParams }: PageProps<"/discover">) {
  const query = await searchParams;
  const viewer = await getViewer();
  const t = await serverT();
  if (one(query.view) === "list") redirect("/discover");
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
