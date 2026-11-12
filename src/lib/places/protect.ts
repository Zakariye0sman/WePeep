// Where a post's own spot is shown, and how near (the owner's map spec, 8 November 2026, "Safety first";
// docs/plans/map.md step 1). A reporter may share exactly where a post was. Two things widen it to about WIDENED_M,
// whatever they chose:
//   - home protection: HOME_POSTS or more of one reporter's posts from within HOME_RADIUS_M of each other, within
//     HOME_DAYS: a spot someone keeps posting from is likely where they live or work;
//   - protected places: within PROTECTED_RADIUS_M of a shelter, a clinic or a social facility, where being seen can put
//     someone in danger. The list is OpenStreetMap's, fetched by area (a tenth of a degree square, about 11 km) and kept
//     here for AREA_FRESH_DAYS: only the area is sent to fetch it, never the position.
// Until a spot has been checked it is shown widened too, so nothing exact is shown that has not been checked. The check
// runs in the background once the post is made (checkTheSpot), and is never undone. An anonymous post never has an
// exact spot at all (lib/posts/create.ts). The reporter always sees their own spot as they shared it.
import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs/queue";
import { USER_AGENT } from "@/lib/places/geocode";
import { kmBetween, type Position } from "@/lib/places/news-map";

export { exactShown, shownSpot, widened, WIDENED_M, type SpotFields } from "@/lib/places/shown-spot";

/** Home protection: this many posts... */
export const HOME_POSTS = 3;
/** ...from within this many metres of each other... */
export const HOME_RADIUS_M = 150;
/** ...within this many days. */
export const HOME_DAYS = 30;
/** A spot this near a protected place is widened. */
export const PROTECTED_RADIUS_M = 200;
/** The areas protected places are fetched by, in degrees, and how long a fetched area is kept. */
const AREA_DEGREES = 0.1;
const AREA_FRESH_DAYS = 30;
const DAY = 86_400_000;
const METRES_PER_DEGREE = 111_320;
const across = (latitude: number) => Math.max(0.01, Math.cos((latitude * Math.PI) / 180));

export const SPOT_CHECK_JOB = "post:spot-check";

// ---------------------------------------------------------------- protected places

export type ProtectedKind = "shelter" | "clinic" | "social";
export type ProtectedFound = { osmId: string; kind: ProtectedKind; latitude: number; longitude: number };
export type Area = { key: string; south: number; west: number; north: number; east: number };
/** The protected places in an area. Throws when they could not be asked for. */
export type ProtectedLookup = (area: Area) => Promise<ProtectedFound[]>;

const OVERPASS_URL = process.env.PROTECTED_PLACES_URL?.trim() || "https://overpass-api.de/api/interpreter";

/** What OpenStreetMap's Overpass service sent, as protected places (anything else in it is left out). */
export function readOverpass(data: unknown): ProtectedFound[] {
  const elements = data && typeof data === "object" && Array.isArray((data as { elements?: unknown }).elements) ? (data as { elements: unknown[] }).elements : [];
  return elements.flatMap((element): ProtectedFound[] => {
    if (!element || typeof element !== "object") return [];
    const one = element as { type?: unknown; id?: unknown; lat?: unknown; lon?: unknown; center?: { lat?: unknown; lon?: unknown }; tags?: Record<string, unknown> };
    const latitude = typeof one.lat === "number" ? one.lat : one.center?.lat;
    const longitude = typeof one.lon === "number" ? one.lon : one.center?.lon;
    if (typeof one.type !== "string" || typeof one.id !== "number" || typeof latitude !== "number" || typeof longitude !== "number") return [];
    const tags = one.tags ?? {};
    const kind: ProtectedKind = tags.social_facility === "shelter" || tags.amenity === "shelter" ? "shelter" : tags.amenity === "clinic" || tags.healthcare === "clinic" ? "clinic" : "social";
    return [{ osmId: `${one.type}/${one.id}`, kind, latitude, longitude }];
  });
}

/** One area's protected places, from OpenStreetMap's Overpass service: only the area's edges are sent. */
export const overpass: ProtectedLookup = async ({ south, west, north, east }) => {
  const box = `${south},${west},${north},${east}`;
  const query = `[out:json][timeout:25];(nwr["amenity"="social_facility"](${box});nwr["social_facility"](${box});nwr["amenity"="clinic"](${box});nwr["healthcare"="clinic"](${box}););out center tags;`;
  const response = await fetch(OVERPASS_URL, {
    method: "POST",
    headers: { "User-Agent": USER_AGENT, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ data: query }),
    signal: AbortSignal.timeout(40_000),
  });
  if (!response.ok) throw new Error(`OpenStreetMap's Overpass service answered ${response.status}`);
  return readOverpass(await response.json());
};

/** The lookup the site uses: Overpass, or none at all where the site is told so (the browser tests: scripts/e2e-server.mjs). */
const siteLookup: ProtectedLookup = (area) => (process.env.PROTECTED_PLACES === "off" ? Promise.resolve([]) : overpass(area));

/** The areas a circle of `metres` about a position touches (one, or up to four near an area's edges). */
export function areasAround(at: Position, metres: number): Area[] {
  const latitudeReach = metres / METRES_PER_DEGREE;
  const longitudeReach = metres / (METRES_PER_DEGREE * across(at.latitude));
  const index = (value: number) => Math.floor(value / AREA_DEGREES + 1e-9);
  const rows = [...new Set([index(at.latitude - latitudeReach), index(at.latitude + latitudeReach)])];
  const columns = [...new Set([index(at.longitude - longitudeReach), index(at.longitude + longitudeReach)])];
  const edge = (value: number) => Math.round(value * AREA_DEGREES * 10) / 10;
  return rows.flatMap((row) => columns.map((column) => ({ key: `${row}:${column}`, south: edge(row), west: edge(column), north: edge(row + 1), east: edge(column + 1) })));
}

/** An area's protected places, fetched first if they never were, or not lately. Throws when they could not be fetched. */
async function placesIn(area: Area, lookup: ProtectedLookup, now: Date): Promise<{ latitude: number; longitude: number }[]> {
  const kept = await db.protectedArea.findUnique({ where: { key: area.key }, select: { fetchedAt: true } });
  if (!kept || now.getTime() - kept.fetchedAt.getTime() > AREA_FRESH_DAYS * DAY) {
    const found = await lookup(area);
    const unique = [...new Map(found.map((one) => [one.osmId, one])).values()];
    await db.$transaction([
      db.protectedPlace.deleteMany({ where: { areaKey: area.key } }),
      db.protectedArea.upsert({ where: { key: area.key }, create: { key: area.key, fetchedAt: now }, update: { fetchedAt: now } }),
      db.protectedPlace.createMany({ data: unique.map((one) => ({ areaKey: area.key, osmId: one.osmId, kind: one.kind, latitude: one.latitude, longitude: one.longitude })) }),
    ]);
  }
  return db.protectedPlace.findMany({ where: { areaKey: area.key }, select: { latitude: true, longitude: true } });
}

/** Whether a position is within PROTECTED_RADIUS_M of a protected place. Throws when an area could not be fetched. */
export async function nearAProtectedPlace(at: Position, lookup: ProtectedLookup = siteLookup, now = new Date()): Promise<boolean> {
  for (const area of areasAround(at, PROTECTED_RADIUS_M)) {
    if ((await placesIn(area, lookup, now)).some((place) => kmBetween(at, place) * 1000 <= PROTECTED_RADIUS_M)) return true;
  }
  return false;
}

// ---------------------------------------------------------------- the check

/** Queues the check of a post's spot (once while it waits). */
export const queueSpotCheck = (postId: string) => enqueue(SPOT_CHECK_JOB, { postId }, { dedupeKey: `spot-check:${postId}` });

/**
 * The job: checks a post's exact spot, near protected places and against the reporter's other spots, and keeps the
 * answer (Post.spotCheckedAt, Post.spotWidened). A spot that makes HOME_POSTS from one place widens all of them. Throws
 * when the protected places could not be fetched: the spot stays widened, and the check is tried again.
 */
export async function checkTheSpot(postId: string, lookup: ProtectedLookup = siteLookup, now = new Date()): Promise<void> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, createdAt: true, anonymous: true, preciseLocationOptIn: true, preciseLatitude: true, preciseLongitude: true, spotCheckedAt: true } });
  if (!post) return;
  if (post.anonymous || !post.preciseLocationOptIn || post.preciseLatitude === null || post.preciseLongitude === null) {
    if (!post.spotCheckedAt) await db.post.update({ where: { id: postId }, data: { spotCheckedAt: now } });
    return;
  }
  const at = { latitude: post.preciseLatitude, longitude: post.preciseLongitude };
  const nearProtected = await nearAProtectedPlace(at, lookup, now);
  const around = { gte: new Date(post.createdAt.getTime() - HOME_DAYS * DAY), lte: new Date(post.createdAt.getTime() + HOME_DAYS * DAY) };
  const theirs = await db.post.findMany({
    where: { authorId: post.authorId, preciseLocationOptIn: true, preciseLatitude: { not: null }, preciseLongitude: { not: null }, createdAt: around },
    select: { id: true, preciseLatitude: true, preciseLongitude: true },
  });
  // (this post is among them)
  const close = theirs.filter((one) => kmBetween(at, { latitude: one.preciseLatitude!, longitude: one.preciseLongitude! }) * 1000 <= HOME_RADIUS_M);
  const home = close.length >= HOME_POSTS;
  await db.$transaction([
    db.post.update({ where: { id: postId }, data: { spotCheckedAt: now, ...(nearProtected || home ? { spotWidened: true } : {}) } }),
    ...(home ? [db.post.updateMany({ where: { id: { in: close.map((one) => one.id) } }, data: { spotWidened: true } })] : []),
  ]);
}

/** Posts with an exact spot not checked yet (made before the check was built, or whose check gave up): queued, a few at a time. */
export async function queueUncheckedSpots(limit = 50): Promise<number> {
  const posts = await db.post.findMany({ where: { preciseLocationOptIn: true, preciseLatitude: { not: null }, spotCheckedAt: null, removedAt: null }, select: { id: true }, orderBy: { createdAt: "desc" }, take: limit });
  let queued = 0;
  for (const post of posts) if (await queueSpotCheck(post.id)) queued += 1;
  return queued;
}
