// The map's marks, grouped (the owner's map spec, 8 November 2026: "server-side clustering by zoom"; docs/plans/map.md
// step 2). Posts that would overlap on the screen at a zoom are one mark, with how many they are, and come apart as the
// map is brought closer: a region, then a city, a neighbourhood, a street. Worked out on the server
// (lib/places/map-view.ts), so a phone is sent only the marks for what is on its screen, however many posts there are.
// Nothing here reads a database, so it can be tested, and an event's outline drawn, anywhere.
import { before, type MapPost } from "@/lib/places/map-layers";
import { flat, type Position } from "@/lib/places/news-map";

/** Marks whose middles would be nearer than this on the screen, in pixels, are one. */
export const GROUP_REACH = 58;
/** The posts sent with a mark (it says how many it holds in all). */
export const GROUP_POSTS = 20;

export type MapMark = Position & {
  /** The posts in it, the one shown on top first: at most GROUP_POSTS. */
  news: MapPost[];
  /** How many posts it holds in all, and of them how many are verified. */
  count: number;
  verified: number;
  /** Its posts are at more than one spot: a tap brings the map closer, and they come apart. */
  spread: boolean;
};

type Group = { x: number; y: number; mark: MapMark; spots: Set<string> };

/**
 * The marks to draw at a zoom. A mark sits where the post on top of it does (the highest layer, then the newest:
 * `before`), and a post joins the nearest mark within `reach` of it, or makes its own. Posts at the same spot are always
 * one mark, however close the map is. A grid of `reach`-sized cells keeps it to a glance at the neighbours of each post.
 */
export function marksAt(posts: readonly MapPost[], zoom: number, reach = GROUP_REACH): MapMark[] {
  const cells = new Map<string, Group[]>();
  const groups: Group[] = [];
  for (const post of [...posts].sort(before)) {
    const at = flat(post, zoom);
    const column = Math.floor(at.x / reach);
    const row = Math.floor(at.y / reach);
    let nearest: Group | null = null;
    let distance = Infinity;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (const group of cells.get(`${column + dx}:${row + dy}`) ?? []) {
          const away = Math.hypot(group.x - at.x, group.y - at.y);
          if (away <= reach && away < distance) [nearest, distance] = [group, away];
        }
      }
    }
    const spot = `${post.latitude},${post.longitude}`;
    if (nearest) {
      const { mark } = nearest;
      if (mark.news.length < GROUP_POSTS) mark.news.push(post);
      mark.count += 1;
      if (post.label === "VERIFIED") mark.verified += 1;
      nearest.spots.add(spot);
      mark.spread = nearest.spots.size > 1;
      continue;
    }
    const group: Group = { ...at, spots: new Set([spot]), mark: { latitude: post.latitude, longitude: post.longitude, news: [post], count: 1, verified: post.label === "VERIFIED" ? 1 : 0, spread: false } };
    groups.push(group);
    const key = `${column}:${row}`;
    cells.set(key, [...(cells.get(key) ?? []), group]);
  }
  return groups.map((group) => group.mark);
}

/** What a mark is called (read out, and shown when it is pointed at). */
export function markName(mark: MapMark): string {
  const [first] = mark.news;
  const one = `${first.kind}${first.place ? ` ${first.joiner} ${first.place.name}` : ""}${first.fixed ? " (fixed)" : ""}: ${first.title}`;
  return mark.count === 1 ? one : `${mark.count} posts. On top: ${one}`;
}

// ---------------------------------------------------------------- an event's outline

const METRES_PER_DEGREE = 111_320;
/** How far an event's outline reaches past its outermost reports, in metres. */
export const OUTLINE_ROOM_M = 150;

const across = (latitude: number) => Math.max(0.01, Math.cos((latitude * Math.PI) / 180));
const cross = (o: Position, a: Position, b: Position) => (a.longitude - o.longitude) * (b.latitude - o.latitude) - (a.latitude - o.latitude) * (b.longitude - o.longitude);

/** A circle about a spot, `metres` across from its middle, as a closed ring of [longitude, latitude]: the area a request
 *  needs covered, or a watched place's reach. */
export function circleRing(middle: Position, metres: number, steps = 48): [number, number][] {
  const ring = Array.from({ length: steps }, (_, index): [number, number] => {
    const angle = (index / steps) * 2 * Math.PI;
    return [middle.longitude + (Math.cos(angle) * metres) / (METRES_PER_DEGREE * across(middle.latitude)), middle.latitude + (Math.sin(angle) * metres) / METRES_PER_DEGREE];
  });
  return [...ring, ring[0]];
}

/** How far a camera's cone reaches on an event's map, in metres, and how wide it opens either side of its bearing. */
export const CONE_REACH_M = 110;
export const CONE_HALF_ANGLE = 28;

/**
 * Which way a report was filmed, as a cone from where it is shown (an event's map; the owner, 13 November 2026): its
 * point there, opening CONE_HALF_ANGLE either side of `heading` (degrees clockwise from north), CONE_REACH_M long; a
 * closed ring of [longitude, latitude].
 */
export function coneOf(apex: Position, heading: number, metres = CONE_REACH_M, half = CONE_HALF_ANGLE, steps = 10): [number, number][] {
  const ring: [number, number][] = [[apex.longitude, apex.latitude]];
  for (let index = 0; index <= steps; index += 1) {
    const bearing = (((heading - half + (2 * half * index) / steps) % 360) + 360) % 360;
    const angle = (bearing * Math.PI) / 180;
    ring.push([apex.longitude + (Math.sin(angle) * metres) / (METRES_PER_DEGREE * across(apex.latitude)), apex.latitude + (Math.cos(angle) * metres) / METRES_PER_DEGREE]);
  }
  return [...ring, ring[0]];
}

/**
 * The outline of an event on the map (the spec's event mode): the smallest shape that holds every report of it, with
 * OUTLINE_ROOM_M around it, as a closed ring of [longitude, latitude] (the order a map's shapes take). For one spot, or
 * reports in a line, a circle about them. Null with no reports.
 */
export function outlineOf(spots: readonly Position[]): [number, number][] | null {
  const unique = [...new Map(spots.map((spot) => [`${spot.latitude},${spot.longitude}`, spot])).values()];
  if (unique.length === 0) return null;
  const middle = { latitude: unique.reduce((sum, one) => sum + one.latitude, 0) / unique.length, longitude: unique.reduce((sum, one) => sum + one.longitude, 0) / unique.length };
  const away = (from: Position, metres: number, angle: number): [number, number] => [
    from.longitude + (Math.cos(angle) * metres) / (METRES_PER_DEGREE * across(from.latitude)),
    from.latitude + (Math.sin(angle) * metres) / METRES_PER_DEGREE,
  ];
  // (the hull: Andrew's monotone chain)
  const sorted = [...unique].sort((one, other) => one.longitude - other.longitude || one.latitude - other.latitude);
  const half = (points: Position[]) => {
    const chain: Position[] = [];
    for (const point of points) {
      while (chain.length >= 2 && cross(chain[chain.length - 2], chain[chain.length - 1], point) <= 0) chain.pop();
      chain.push(point);
    }
    chain.pop();
    return chain;
  };
  const hull = sorted.length < 3 ? [] : [...half(sorted), ...half([...sorted].reverse())];
  if (hull.length < 3) {
    const metresFromMiddle = (one: Position) => Math.hypot((one.latitude - middle.latitude) * METRES_PER_DEGREE, (one.longitude - middle.longitude) * METRES_PER_DEGREE * across(middle.latitude));
    const reach = Math.max(OUTLINE_ROOM_M * 2, ...unique.map((one) => metresFromMiddle(one) + OUTLINE_ROOM_M));
    const ring = Array.from({ length: 32 }, (_, index) => away(middle, reach, (index / 32) * 2 * Math.PI));
    return [...ring, ring[0]];
  }
  // (each corner pushed out from the middle, so the reports nearest the edge are well inside it)
  const ring = hull.map((corner) => {
    const angle = Math.atan2(corner.latitude - middle.latitude, (corner.longitude - middle.longitude) * across(middle.latitude));
    return away(corner, OUTLINE_ROOM_M, angle);
  });
  return [...ring, ring[0]];
}
