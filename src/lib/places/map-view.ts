// What the Discover map shows for one view of it (the owner's map spec, 8 November 2026; docs/plans/map.md steps 2 and
// 3): the marks for the posts in view at its zoom, grouped here on the server (lib/places/map-clusters.ts); the events in
// view; how many posts are in view and how many of them verified; and the list that goes under the map. The map asks
// for it each time it comes to rest (app/api/map/route.ts).
//
// Where a post sits is decided as everywhere else (lib/places/shown-spot.ts): its own spot where its reporter shared
// it, exactly or widened to about 500 metres; otherwise the centre of its place. Whether a post is in view is decided
// by that position alone, never by where anyone stood: the box is read a little wider from the database, and what is in
// it is then sorted by the position each post is shown at, so that asking about a smaller and smaller box tells nothing
// more than the map shows. Replies, posts taken down, and posts whose place is still held back are never on it; an
// anonymous post is by "Anonymous source".
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { GROUP_POSTS, marksAt, outlineOf, type MapMark } from "@/lib/places/map-clusters";
import { before, CITY_REACH, EVENT_DEVELOPING_MS, layerOf, POST_LAYERS, spanOf, zoomBand, type MapLabel, type MapLayer, type MapPost, type MapStory, type MapTime, type ZoomBand } from "@/lib/places/map-layers";
import { storiesOnTheMap } from "@/lib/places/map-stories";
import { heatWeight, type Position } from "@/lib/places/news-map";
import { shownSpot } from "@/lib/places/shown-spot";
import { ANONYMOUS_NAME, placeShown } from "@/lib/posts/anonymous";
import { nameOf } from "@/lib/posts/comments-rules";
import { labelWords } from "@/lib/posts/labels";
import { excerpt, placeWord, postKind } from "@/lib/site/format";

/** The newest posts read for one view, at most (`more` says there were more: the reader can choose a shorter time). */
export const MAP_VIEW_MAX = 3000;
/** The list under the map holds this many at most. */
export const LIST_MAX = 30;
/** The newsroom stories sent with a view, at most (the newest). */
export const STORIES_MAX = 60;
/** The box is read this much wider, in degrees (about a kilometre), so that no post shown inside it is missed. */
const MARGIN = 0.01;

export type MapBox = { west: number; south: number; east: number; north: number };
export type MapViewRequest = {
  box: MapBox;
  zoom: number;
  time: MapTime;
  layers: readonly MapLayer[];
  /** Leave out what nobody has checked yet. */
  hideUnverified?: boolean;
  /** An event's map: its reports alone, whatever the time and the box (event mode). */
  eventId?: string | null;
  /** Every post in view besides (for a replay, which groups them as it goes). An event's map always has them. */
  all?: boolean;
  now?: Date;
};
export type EventMark = Position & { id: string; title: string; reports: number; serious: boolean; lastAt: number | null; developing: boolean };
export type MapView = {
  /** What the zoom shows (lib/places/map-layers.ts, zoomBand). */
  band: ZoomBand;
  marks: MapMark[];
  /** "Anyone nearby?" requests in view, drawn as the area that needs covering (from a neighbourhood's zoom). */
  requests: MapPost[];
  /** Newsroom stories that name a place in view (from a city's zoom; never on an event's map). */
  stories: MapStory[];
  list: MapPost[];
  total: number;
  verified: number;
  events: EventMark[];
  /** There were more posts than MAP_VIEW_MAX in this time: the oldest are left out. */
  more: boolean;
  /** The heat: each post in view as [latitude, longitude, how much it counts]. */
  heat: [number, number, number][];
  /** Every post in view (`all`, and an event's map). */
  posts?: MapPost[];
  /** Event mode: the event's outline, and its reports in the order they came (numbered on the map). */
  outline?: [number, number][] | null;
  order?: string[];
};

const heatOf = (posts: readonly MapPost[], now: Date): [number, number, number][] =>
  posts.map((post) => [Math.round(post.latitude * 1e5) / 1e5, Math.round(post.longitude * 1e5) / 1e5, heatWeight(now.getTime() - post.at)]);

/** A box that is one: its edges in order and on the map, west east of east when it crosses the 180th meridian. */
export function readBox(west: unknown, south: unknown, east: unknown, north: unknown): MapBox | null {
  const numbers = [west, south, east, north].map((value) => (typeof value === "string" && value.trim() !== "" ? Number(value) : typeof value === "number" ? value : NaN));
  if (numbers.some((value) => !Number.isFinite(value))) return null;
  const [w, s, e, n] = numbers;
  if (s < -90 || n > 90 || s > n || w < -540 || e > 540) return null;
  // (a map wrapped more than once round the world, far out: all of it)
  if (e - w >= 360) return { west: -180, south: s, east: 180, north: n };
  // (a map moved round past the 180th meridian gives edges beyond it: brought back, only then)
  const wrap = (value: number) => (value >= -180 && value <= 180 ? value : ((((value + 180) % 360) + 360) % 360) - 180);
  const eastern = wrap(e);
  return { west: wrap(w), south: s, east: eastern === -180 && e > w ? 180 : eastern, north: n };
}

/** The spans of longitude a box covers (two when it crosses the 180th meridian). */
const longitudes = (box: MapBox, margin = 0): { gte: number; lte: number }[] =>
  box.west <= box.east ? [{ gte: box.west - margin, lte: box.east + margin }] : [{ gte: box.west - margin, lte: 180 }, { gte: -180, lte: box.east + margin }];

/** Whether a position is in a box. */
export const inBox = (box: MapBox, at: Position): boolean =>
  at.latitude >= box.south && at.latitude <= box.north && longitudes(box).some((span) => at.longitude >= span.gte && at.longitude <= span.lte);

const SELECT = {
  id: true,
  type: true,
  clip: true,
  appeal: true,
  asking: true,
  status: true,
  stance: true,
  visibilityScore: true,
  sensitive: true,
  incidentId: true,
  headline: true,
  body: true,
  createdAt: true,
  anonymous: true,
  fixedAt: true,
  preciseLocationOptIn: true,
  preciseLatitude: true,
  preciseLongitude: true,
  spotCheckedAt: true,
  spotWidened: true,
  event: { select: { id: true, startsAt: true, endsAt: true } },
  author: { select: { username: true, displayName: true } },
  location: { select: { slug: true, name: true, latitude: true, longitude: true } },
  media: { select: { id: true, kind: true, altText: true, capturedInApp: true, captureHeading: true }, where: { status: "READY" }, orderBy: { createdAt: "asc" }, take: 1 },
} as const satisfies Prisma.PostSelect;

/** A gathering is on the map until it is over (its end, or six hours after it starts when no end is said). */
const GATHERING_LASTS_MS = 6 * 3_600_000;
const over = (event: { startsAt: Date; endsAt: Date | null } | null, now: Date) =>
  event !== null && (event.endsAt ?? new Date(event.startsAt.getTime() + GATHERING_LASTS_MS)).getTime() < now.getTime();
type Row = Prisma.PostGetPayload<{ select: typeof SELECT }>;

/** A post as the map shows it, or null when it has no position to be shown at. */
export function toMapPost(post: Row): MapPost | null {
  const spot = shownSpot(post);
  const latitude = spot?.position.latitude ?? post.location?.latitude ?? null;
  const longitude = spot?.position.longitude ?? post.location?.longitude ?? null;
  if (latitude === null || longitude === null) return null;
  const [file] = post.media;
  const label: MapLabel = labelWords(post.status, post.stance) === "Opinion" ? "OPINION" : post.status;
  return {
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
    exact: spot?.exact ?? false,
    media: file && (file.kind === "IMAGE" || file.kind === "VIDEO") ? { id: file.id, kind: file.kind, altText: file.altText } : null,
    fixed: post.type === "LOCAL_ISSUE" && Boolean(post.fixedAt),
    layer: layerOf({ type: post.type, appeal: post.appeal, asking: post.asking, gathering: Boolean(post.event) }),
    label,
    evidence: post.visibilityScore,
    sensitive: post.sensitive,
    incidentId: post.incidentId,
    appeal: post.appeal,
    onScene: Boolean(file?.capturedInApp),
    heading: file?.capturedInApp && file.captureHeading !== null ? file.captureHeading : null,
  };
}

const live = { parentId: null, removedAt: null } as const;

/** The map for one view of it. */
export async function mapView(request: MapViewRequest): Promise<MapView> {
  const now = request.now ?? new Date();
  const wanted = new Set(request.layers);
  const span = spanOf(request.time);
  const since = Number.isFinite(span) ? new Date(now.getTime() - span) : null;

  if (request.eventId) {
    const rows = await db.post.findMany({ where: { AND: [{ ...live, incidentId: request.eventId }, placeShown(now)] }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: MAP_VIEW_MAX, select: SELECT });
    const posts = rows.flatMap((row) => toMapPost(row) ?? []);
    return {
      band: zoomBand(request.zoom),
      marks: marksAt(posts, request.zoom),
      requests: [],
      stories: [],
      list: [...posts].sort(before).slice(0, LIST_MAX),
      total: posts.length,
      verified: posts.filter((post) => post.label === "VERIFIED").length,
      events: [],
      more: rows.length === MAP_VIEW_MAX,
      heat: heatOf(posts, now),
      posts,
      outline: outlineOf(posts),
      order: posts.map((post) => post.id),
    };
  }

  const box = request.box;
  const wider = { gte: Math.max(-90, box.south - MARGIN), lte: Math.min(90, box.north + MARGIN) };
  const spans = longitudes(box, MARGIN);
  const wantsPosts = POST_LAYERS.some((layer) => wanted.has(layer));
  const rows = wantsPosts
    ? await db.post.findMany({
        where: {
          AND: [
            { ...live, ...(since ? { createdAt: { gte: since } } : {}) },
            placeShown(now),
            {
              OR: spans.flatMap((longitude) => [
                { location: { latitude: wider, longitude } },
                { anonymous: false, preciseLocationOptIn: true, preciseLatitude: wider, preciseLongitude: longitude },
              ]),
            },
          ],
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: MAP_VIEW_MAX,
        select: SELECT,
      })
    : [];
  // (a gathering only until it is over: the owner's map spec, "upcoming only, gone once over")
  const posts = rows
    .filter((row) => !over(row.event, now))
    .flatMap((row) => toMapPost(row) ?? [])
    .filter((post) => inBox(box, post) && wanted.has(post.layer) && !(request.hideUnverified && post.label === "UNVERIFIED"));
  // (what this zoom shows: lib/places/map-layers.ts. The list and the counts are of everything in view, whatever the zoom)
  const band = zoomBand(request.zoom);
  const marked = band === "region" ? [] : posts.filter((post) => post.layer !== "requests" && (post.layer !== "gatherings" || band === "street"));

  const events = wanted.has("events")
    ? (
        await db.incident.findMany({
          where: {
            mergedIntoId: null,
            latitude: { gte: box.south, lte: box.north },
            OR: longitudes(box).map((longitude) => ({ longitude })),
            posts: { some: { ...live, ...(since ? { createdAt: { gte: since } } : {}) } },
          },
          orderBy: { updatedAt: "desc" },
          take: 50,
          select: { id: true, title: true, latitude: true, longitude: true, serious: true, _count: { select: { posts: { where: live } } }, posts: { where: live, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } } },
        })
      ).flatMap((incident) => {
        if (incident.latitude === null || incident.longitude === null) return [];
        const lastAt = incident.posts[0]?.createdAt.getTime() ?? null;
        return [{ id: incident.id, title: incident.title, latitude: incident.latitude, longitude: incident.longitude, reports: incident._count.posts, serious: incident.serious, lastAt, developing: lastAt !== null && now.getTime() - lastAt <= EVENT_DEVELOPING_MS }];
      })
    : [];

  return {
    band,
    marks: marksAt(marked, request.zoom, band === "city" ? CITY_REACH : undefined),
    requests: band === "neighbourhood" || band === "street" ? posts.filter((post) => post.layer === "requests") : [],
    stories: wanted.has("news") && band !== "region" ? (await storiesOnTheMap(now)).filter((story) => inBox(box, story) && (!since || story.at >= since.getTime())).slice(0, STORIES_MAX) : [],
    list: [...posts].sort(before).slice(0, LIST_MAX),
    total: posts.length,
    verified: posts.filter((post) => post.label === "VERIFIED").length,
    events,
    more: rows.length === MAP_VIEW_MAX,
    heat: heatOf(posts, now),
    ...(request.all ? { posts } : {}),
  };
}

/** How many posts a mark sends with it at most (the rest are on their place's page). */
export { GROUP_POSTS };
