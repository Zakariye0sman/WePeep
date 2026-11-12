// The map of news on the Discover page, in numbers: what a post on it is, how much it counts on the heat, what a zoom
// means on the ground, and where the map starts. (In a file of its own, with nothing from the browser or the database in
// it, so that it can be tested and used on both sides. The layers, the time and the marks: lib/places/map-layers.ts and
// lib/places/map-clusters.ts. The radius slider and the bubbles grouped in the browser were taken out with the map
// redesign of 12 November 2026: the marks are grouped on the server, docs/plans/map.md.)

/** A post as the map needs it. `latitude` and `longitude` are where its mark sits: see `exact`. */
export type MapNews = {
  id: string;
  /** "Clip", "Picture", "Report"..., and the word that joins it to its place ("from", "in"). */
  kind: string;
  /** What kind of post it is, for its marker's ring: a report, footage, a local issue, or a clip. */
  sort: "report" | "footage" | "issue" | "clip";
  joiner: string;
  title: string;
  by: string;
  /** When it was posted (milliseconds). */
  at: number;
  place: { slug: string; name: string } | null;
  latitude: number;
  longitude: number;
  /** Its reporter chose to share exactly where it was. Otherwise it sits at the centre of its place. */
  exact: boolean;
  media: { id: string; kind: "IMAGE" | "VIDEO"; altText: string | null } | null;
  /** A local issue its reporter said is fixed (lib/posts/fixed.ts). */
  fixed?: boolean;
};

export type Position = { latitude: number; longitude: number };

// ---------------------------------------------------------------- the heat and the zoom

const DAY = 86_400_000;

/** How much a post counts on the heatmap, by how old it is: the newest the most (a month old, a fifth as much). */
export function heatWeight(ageMs: number): number {
  if (ageMs < DAY) return 1;
  if (ageMs < 7 * DAY) return 0.65;
  if (ageMs < 30 * DAY) return 0.4;
  return 0.2;
}

/** The furthest the map ever opens out to (from its middle to its nearer edge): most of a continent. */
const REACH_MAX_KM = 5000;

/** Metres to a pixel at the equator with the whole world one tile wide (the web's usual flat map, 256-pixel tiles). */
const METRES_PER_PIXEL = 156543.03392;
/** (the flat map has no poles: a position is never taken to be nearer one than this) */
const FURTHEST_NORTH = 85;

const spread = (latitude: number) => Math.cos((Math.min(Math.max(latitude, -FURTHEST_NORTH), FURTHEST_NORTH) * Math.PI) / 180);

/**
 * The zoom at which a radius reaches from the middle of the map to its nearer edge. `size`: the smaller of the map's
 * width and height, in pixels. So everything within the radius is on the screen, whatever shape the screen is.
 */
export function zoomFor(radiusKm: number, latitude: number, size: number): number {
  return Math.log2((METRES_PER_PIXEL * spread(latitude) * (size / 2)) / (radiusKm * 1000));
}

/** Where a position is on the flat map at a zoom, in pixels. */
export function flat(position: Position, zoom: number): { x: number; y: number } {
  const world = 256 * 2 ** zoom;
  const sine = Math.sin((Math.min(Math.max(position.latitude, -FURTHEST_NORTH), FURTHEST_NORTH) * Math.PI) / 180);
  return { x: ((position.longitude + 180) / 360) * world, y: (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * world };
}

// ---------------------------------------------------------------- where the map starts

/** How far apart two positions are, in kilometres, over the ground. */
export function kmBetween(one: Position, other: Position): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const a =
    Math.sin(radians(other.latitude - one.latitude) / 2) ** 2 +
    Math.cos(radians(one.latitude)) * Math.cos(radians(other.latitude)) * Math.sin(radians(other.longitude - one.longitude) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** With nothing to go by, a place is shown with this much around it. */
export const START_RADIUS_KM = 25;
const NEAREST_RADIUS_KM = 10;
/** The map opens reaching this much further than the news it is opened on, so that no bubble (or its name) is at the edge. */
const ROOM = 1.7;

/**
 * Where the map is when it opens. For someone with a place of their own: on their place, reaching far enough to
 * take in the nearest news (so that it never opens on an empty map while there is news to show). For anyone else:
 * on all the news there is. Null: there is nothing to draw a map of.
 */
export function startView(news: readonly Position[], home: Position | null): (Position & { radiusKm: number }) | null {
  const within = (radius: number) => Math.min(Math.max(radius, NEAREST_RADIUS_KM), REACH_MAX_KM);
  if (home) {
    if (news.length === 0) return { latitude: home.latitude, longitude: home.longitude, radiusKm: START_RADIUS_KM };
    return { latitude: home.latitude, longitude: home.longitude, radiusKm: within(Math.min(...news.map((item) => kmBetween(home, item))) * ROOM) };
  }
  if (news.length === 0) return null;
  const latitudes = news.map((item) => item.latitude);
  const longitudes = news.map((item) => item.longitude);
  const middle = { latitude: (Math.min(...latitudes) + Math.max(...latitudes)) / 2, longitude: (Math.min(...longitudes) + Math.max(...longitudes)) / 2 };
  return { ...middle, radiusKm: within(Math.max(...news.map((item) => kmBetween(middle, item))) * ROOM) };
}
