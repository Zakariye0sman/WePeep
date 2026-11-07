// One place: everything reported from it, recent first, better evidenced above worse.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { setHomePlaceAction, watchPlaceAction } from "@/app/actions";
import { OfficialWarnings } from "@/components/maps/official-warnings";
import { EventWhen } from "@/components/posts/event-when";
import { FollowButton } from "@/components/people/follow-button";
import { PostList } from "@/components/posts/post-card";
import { PlacesMap } from "@/components/maps/places-map";
import { ShareButton } from "@/components/posts/share-button";
import { db } from "@/lib/db";
import { hideWhoAndWhere, placeShown } from "@/lib/posts/anonymous";
import { upcomingIn } from "@/lib/posts/events";
import { quietFor } from "@/lib/moderation/mutes";
import { placePosts } from "@/lib/posts/queries";
import { savedAmong } from "@/lib/posts/saves";
import { getViewer } from "@/lib/accounts/session";
import { shareMeta } from "@/lib/site/share";
import { PlaceReporters } from "@/components/places/place-reporters";
import { PLACE_KINDS } from "@/lib/places/kinds";
import { PAGE_SIZE } from "@/lib/posts/queries";
import { MorePosts } from "@/components/feed/more-posts";
import { moreOfPlace } from "@/app/feed-actions";

export const dynamic = "force-dynamic";

// (what it can show: lib/places/kinds.ts)
const KINDS = PLACE_KINDS;

export async function generateMetadata({ params }: PageProps<"/discover/[place]">): Promise<Metadata> {
  const { place: slug } = await params;
  const place = await db.location.findUnique({ where: { slug }, select: { name: true } });
  // (its feed, for reader apps: ./rss/route.ts)
  return place ? { ...shareMeta({ title: place.name, description: `What has been reported in ${place.name}.` }), alternates: { types: { "application/rss+xml": `/discover/${slug}/rss` } } } : { title: "Discover" };
}

export default async function PlacePage({ params, searchParams }: PageProps<"/discover/[place]">) {
  const { place: slug } = await params;
  const query = await searchParams;
  const place = await db.location.findUnique({
    where: { slug },
    select: { id: true, slug: true, name: true, region: true, country: true, latitude: true, longitude: true, parent: { select: { slug: true, name: true } }, children: { orderBy: { name: "asc" }, select: { slug: true, name: true } } },
  });
  if (!place) notFound();
  const viewer = await getViewer();
  const now = new Date();
  const asked = Array.isArray(query.show) ? query.show[0] : query.show;
  const kind = KINDS.find((item) => item.key === asked) ?? KINDS[0];
  const pageAsked = Array.isArray(query.page) ? query.page[0] : query.page;
  const page = Math.max(0, Number(pageAsked) || 0);

  const [found, me, follow] = await Promise.all([
    placePosts(place.id, now, await quietFor(viewer?.id)),
    viewer ? db.user.findUnique({ where: { id: viewer.id }, select: { homeLocationId: true } }) : null,
    viewer ? db.follow.findFirst({ where: { followerId: viewer.id, locationId: place.id }, select: { id: true, alerts: true } }) : null,
  ]);
  // (anyone may read this page: an anonymous post on it says nobody's name, lib/posts/anonymous.ts)
  const all = hideWhoAndWhere(found, viewer?.id, now);
  const posts = kind.types ? all.filter((post) => (kind.types as readonly string[]).includes(post.type)) : all;
  const here = `/discover/${place.slug}`;
  const upcoming = await upcomingIn(place.id);

  return (
    <div className="max-w-3xl">
      {place.parent ? (
        <p className="kicker">
          <Link href={`/discover/${place.parent.slug}`} className="hover:text-ink hover:underline">{place.parent.name}</Link>
        </p>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="headline text-3xl">{place.name}</h1>
          {place.region || place.country ? <p className="text-ink-soft">{[place.region, place.country].filter(Boolean).join(", ")}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <FollowButton kind="place" id={place.id} following={Boolean(follow)} returnTo={here} what={place.name} />
          {/* (told of each report from it, as of one's own place: lib/social/watch.ts) */}
          {viewer ? (
            <form action={watchPlaceAction} data-acts>
              <input type="hidden" name="locationId" value={place.id} />
              <input type="hidden" name="watch" value={follow?.alerts ? "no" : "yes"} />
              <input type="hidden" name="returnTo" value={here} />
              <button type="submit" className="button button-small" aria-pressed={Boolean(follow?.alerts)} title="Be told of each report from here, three a day at most">{follow?.alerts ? "Watching" : "Watch this place"}</button>
            </form>
          ) : null}
          <ShareButton path={here} title={place.name} />
          {viewer && me?.homeLocationId !== place.id ? (
            <form action={setHomePlaceAction} data-acts>
              <input type="hidden" name="place" value={place.name} />
              <input type="hidden" name="returnTo" value={here} />
              <button type="submit" className="button button-small">Make this my place</button>
            </form>
          ) : null}
          <Link href={`/new?type=LOCAL_ISSUE&place=${encodeURIComponent(place.slug)}`} className="button button-small button-primary" data-acts>Report from here</Link>
          {/* (who reports from here, most trusted first: lib/social/directory.ts) */}
          <Link href={`/discover/${place.slug}?reporters=1#reporters`} className="button button-small" scroll={false}>Reporters here</Link>
        </div>
      </div>
      {viewer && me?.homeLocationId === place.id ? <p className="hint mt-1">This is your place: Discover opens on it.</p> : null}
      {query.reporters === "1" ? <PlaceReporters place={place} viewerId={viewer?.id ?? null} /> : null}
      {/* (the National Weather Service's, for this place: they come in on their own) */}
      {place.latitude !== null && place.longitude !== null ? <Suspense fallback={null}><OfficialWarnings place={{ latitude: place.latitude, longitude: place.longitude }} className="mt-3" /></Suspense> : null}

      {place.children.length ? (
        <p className="mt-3 text-sm">
          Neighbourhoods:{" "}
          {place.children.map((child, index) => (
            <span key={child.slug}>
              {index ? ", " : ""}
              <Link href={`/discover/${child.slug}`} className="link">{child.name}</Link>
            </span>
          ))}
        </p>
      ) : null}

      {place.latitude !== null && place.longitude !== null ? (
        <div className="mt-4">
          <PlacesMap
            label={`Map of ${place.name}`}
            className="h-64"
            places={[{ slug: place.slug, name: place.name, latitude: place.latitude, longitude: place.longitude, posts: all.length }]}
            points={(await db.post.findMany({
              // (never while the place is held back: that delay is for someone who has not left yet)
              where: { AND: [{ locationId: place.id, removedAt: null, preciseLocationOptIn: true, preciseLatitude: { not: null }, preciseLongitude: { not: null } }, placeShown(now)] },
              orderBy: { createdAt: "desc" },
              take: 100,
              select: { id: true, headline: true, body: true, preciseLatitude: true, preciseLongitude: true },
            })).map((post) => ({ id: post.id, title: post.headline || post.body.slice(0, 80), latitude: post.preciseLatitude!, longitude: post.preciseLongitude! }))}
          />
          <p className="hint mt-1">The circle is the centre of {place.name}. A dot is a report whose reporter chose to share exactly where it was.</p>
        </div>
      ) : null}

      {/* (events announced from here, the soonest first: lib/posts/events.ts) */}
      {upcoming.length ? (
        <section aria-labelledby="coming-up" className="mt-6">
          <h2 id="coming-up" className="section-title">Coming up</h2>
          <ul className="divide-y divide-rule">
            {upcoming.map((event) => (
              <li key={event.id}>
                <Link href={`/post/${event.post.id}`} className="block py-3 hover:bg-surface">
                  <EventWhen startsAt={event.startsAt} endsAt={event.endsAt} className="block text-sm font-semibold text-brand-ink" />
                  <span className="block font-semibold">{event.post.headline || event.post.body.slice(0, 100)}</span>
                  <span className="block text-sm text-ink-soft">{event.place}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <nav aria-label="What to show" className="-mx-4 mt-4 flex overflow-x-auto border-b border-rule px-4">
        {KINDS.map((item) => (
          <Link key={item.key} href={item.key === "all" ? here : `${here}?show=${item.key}`} className="tab" aria-current={item.key === kind.key ? "page" : undefined}>
            {item.label}
          </Link>
        ))}
      </nav>
      <div className="mt-4">
        <PostList posts={posts.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)} now={now} saved={await savedAmong(viewer?.id, posts.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((post) => post.id))} empty="Nothing of this kind has been reported from here yet." />
      </div>
      {/* (the pages after the first come in as the reader scrolls: components/feed/more-posts.tsx) */}
      {page === 0 && posts.length > PAGE_SIZE ? (
        <MorePosts key={now.toISOString()} loadAction={moreOfPlace.bind(null, place.slug, kind.key)} href={kind.key === "all" ? here : `${here}?show=${kind.key}`} />
      ) : page > 0 ? (
        <nav aria-label="Pages" className="mt-6 flex justify-between">
          <Link href={`${here}?${new URLSearchParams({ ...(kind.key === "all" ? {} : { show: kind.key }), ...(page > 1 ? { page: String(page - 1) } : {}) })}`} className="button">Newer</Link>
          {posts.length > (page + 1) * PAGE_SIZE ? <Link href={`${here}?${new URLSearchParams({ ...(kind.key === "all" ? {} : { show: kind.key }), page: String(page + 1) })}`} className="button">Older</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
