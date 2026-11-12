// What the Discover page's map of news shows (lib/places/news-map.ts has how it is drawn).
//
// A post is on the map at the centre of the place it was filed under. Only a post whose reporter chose, for that
// post, to share exactly where it was is put there instead. Nothing else about where anyone stood is ever sent to a
// reader's browser. Replies and posts that were taken down or deleted are never on it, nor a post whose place its
// reporter chose to hold back for a while (lib/posts/anonymous.ts, the place's delay) until that time; an anonymous
// post is by "Anonymous source".
import { ANONYMOUS_NAME, placeShown } from "@/lib/posts/anonymous";
import { nameOf } from "@/lib/posts/comments-rules";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { excerpt, placeWord, postKind } from "@/lib/site/format";
import type { MapNews } from "@/lib/places/news-map";
import { shownSpot } from "@/lib/places/shown-spot";

/** The map shows the newest posts, this many at most. */
export const MAP_NEWS_MAX = 300;

const live = { parentId: null, removedAt: null } as const;

/** The newest posts that have a place on the map (`only`: of these, such as one event's). */
export async function mapNews(take = MAP_NEWS_MAX, only: Prisma.PostWhereInput = {}): Promise<MapNews[]> {
  const posts = await db.post.findMany({
    where: {
      AND: [
        {
          ...live,
          ...only,
          OR: [
            { location: { latitude: { not: null }, longitude: { not: null } } },
            { preciseLocationOptIn: true, preciseLatitude: { not: null }, preciseLongitude: { not: null } },
          ],
        },
        placeShown(),
      ],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
    select: {
      id: true,
      type: true,
      clip: true,
      headline: true,
      body: true,
      createdAt: true,
      anonymous: true,
      preciseLocationOptIn: true,
      fixedAt: true,
      preciseLatitude: true,
      preciseLongitude: true,
      spotCheckedAt: true,
      spotWidened: true,
      author: { select: { username: true, displayName: true } },
      location: { select: { slug: true, name: true, latitude: true, longitude: true } },
      media: { select: { id: true, kind: true, altText: true }, where: { status: "READY" }, orderBy: { createdAt: "asc" }, take: 1 },
    },
  });
  return posts.flatMap((post): MapNews[] => {
    // (its own spot where its reporter shared it, exactly or widened to about 500 metres: lib/places/protect.ts; an
    // anonymous post's never, CLAUDE.md "Safety on the map"; otherwise the centre of its place)
    const spot = shownSpot(post);
    const exact = spot?.exact ?? false;
    const latitude = spot?.position.latitude ?? post.location?.latitude;
    const longitude = spot?.position.longitude ?? post.location?.longitude;
    if (latitude === null || latitude === undefined || longitude === null || longitude === undefined) return [];
    const [file] = post.media;
    return [
      {
        id: post.id,
        kind: postKind(post),
        sort: post.clip ? "clip" : post.type === "FOOTAGE" ? "footage" : post.type === "LOCAL_ISSUE" ? "issue" : "report",
        joiner: placeWord(post.type),
        title: post.headline || excerpt(post.body, 90),
        by: post.anonymous ? ANONYMOUS_NAME : post.author.username ? nameOf(post.author) : "A reporter",
        at: post.createdAt.getTime(),
        place: post.location ? { slug: post.location.slug, name: post.location.name } : null,
        latitude,
        longitude,
        exact,
        media: file && (file.kind === "IMAGE" || file.kind === "VIDEO") ? { id: file.id, kind: file.kind, altText: file.altText } : null,
        fixed: post.type === "LOCAL_ISSUE" && Boolean(post.fixedAt),
      },
    ];
  });
}

/**
 * Places that have been reported from and are not on the map: the name has not been looked up yet (it is, a little
 * while after a place's first report), or the lookup found nothing. They are listed under the map, so that what was
 * reported there can still be found.
 */
export async function placesOffTheMap(): Promise<{ slug: string; name: string; posts: number }[]> {
  const places = await db.location.findMany({
    where: { OR: [{ latitude: null }, { longitude: null }], posts: { some: { ...live, ...placeShown() } } },
    orderBy: { name: "asc" },
    select: { slug: true, name: true, _count: { select: { posts: { where: { ...live, ...placeShown() } } } } },
  });
  return places.map((place) => ({ slug: place.slug, name: place.name, posts: place._count.posts }));
}
