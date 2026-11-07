// The map of news on the Discover page, in numbers: how far the slider reaches and what zoom that is, which posts share
// a bubble, and where the map starts. (In a file of its own, with nothing from the browser or the database in it, so
// that it can be tested and used on both sides.)

/** A post as the map needs it. `latitude` and `longitude` are where its bubble sits: see `exact`. */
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

// ---------------------------------------------------------------- the radius slider

const DAY = 86_400_000;

/** The times the map can show (the owner, 22 October 2026): the posts of the last day, week or month, or all of them. */
export const MAP_TIMES = [
  { id: "day", label: "24 hours", span: DAY },
  { id: "week", label: "Week", span: 7 * DAY },
  { id: "month", label: "Month", span: 30 * DAY },
  { id: "all", label: "All", span: Infinity },
] as const;
export type MapTime = (typeof MAP_TIMES)[number]["id"];

/** The posts of a time on the map, as of `now`. */
export function newsWithin(news: readonly MapNews[], time: MapTime, now: number): readonly MapNews[] {
  const span = MAP_TIMES.find((one) => one.id === time)!.span;
  return span === Infinity ? news : news.filter((item) => now - item.at < span);
}

/** How much a post counts on the heatmap, by how old it is: the newest the most (a month old, a fifth as much). */
export function heatWeight(ageMs: number): number {
  if (ageMs < DAY) return 1;
  if (ageMs < 7 * DAY) return 0.65;
  if (ageMs < 30 * DAY) return 0.4;
  return 0.2;
}

/** The slider goes from a few streets to most of a continent. */
export const RADIUS_MIN_KM = 0.5;
export const RADIUS_MAX_KM = 5000;
export const SLIDER_STEPS = 100;

/**
 * The radius a place on the slider stands for. Each step multiplies it by the same amount, so that the near end has
 * as much room as the far end (a slider that went up evenly would spend nearly all of itself on distances nobody
 * means by "local").
 */
export function radiusAt(step: number): number {
  const share = Math.min(Math.max(step, 0), SLIDER_STEPS) / SLIDER_STEPS;
  return RADIUS_MIN_KM * (RADIUS_MAX_KM / RADIUS_MIN_KM) ** share;
}

/** The place on the slider nearest to a radius. */
export function stepFor(radiusKm: number): number {
  const radius = Math.min(Math.max(radiusKm, RADIUS_MIN_KM), RADIUS_MAX_KM);
  return Math.round((Math.log(radius / RADIUS_MIN_KM) / Math.log(RADIUS_MAX_KM / RADIUS_MIN_KM)) * SLIDER_STEPS);
}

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

/** The other way round: the radius that a zoom shows. */
export function radiusShown(zoom: number, latitude: number, size: number): number {
  return (METRES_PER_PIXEL * spread(latitude) * (size / 2)) / 2 ** zoom / 1000;
}

/** Whether distances are said in miles where this reader is (by their browser's language and country). */
export function usesMiles(locale: string | undefined): boolean {
  const country = /[-_]([A-Za-z]{2})\b/.exec(locale ?? "")?.[1]?.toUpperCase();
  return country === "US" || country === "GB" || country === "LR" || country === "MM";
}

const tidy = (value: number): string => {
  if (value < 10) return String(Math.round(value * 10) / 10);
  if (value < 100) return String(Math.round(value));
  const unit = 10 ** (Math.floor(Math.log10(value)) - 1);
  return (Math.round(value / unit) * unit).toLocaleString("en-US");
};

/** "800 m", "2.5 km", "25 km", "1,200 km"; or "0.5 mi", "15 mi". */
export function radiusLabel(radiusKm: number, miles: boolean): string {
  if (miles) return `${tidy(radiusKm / 1.609344)} mi`;
  if (radiusKm < 1) return `${Math.round(radiusKm * 100) * 10} m`;
  return `${tidy(radiusKm)} km`;
}

// ---------------------------------------------------------------- bubbles

/** Bubbles whose middles would be nearer than this on the screen (in pixels) are one bubble. */
export const BUBBLE_REACH = 58;

/** Where a position is on the flat map at a zoom, in pixels. */
export function flat(position: Position, zoom: number): { x: number; y: number } {
  const world = 256 * 2 ** zoom;
  const sine = Math.sin((Math.min(Math.max(position.latitude, -FURTHEST_NORTH), FURTHEST_NORTH) * Math.PI) / 180);
  return { x: ((position.longitude + 180) / 360) * world, y: (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * world };
}

/** One bubble on the map: where it sits, and the posts in it, newest first. */
export type Bubble = Position & { news: MapNews[] };

/**
 * The bubbles to draw at a zoom. Posts in the same place are always one bubble (they sit on the same spot); posts
 * that would overlap on the screen at this zoom are one too, and come apart as the map is brought closer. A bubble
 * sits where its newest post does, and its newest post is the one it shows.
 */
export function bubblesAt(news: readonly MapNews[], zoom: number, reach = BUBBLE_REACH): Bubble[] {
  const bubbles: (Bubble & { x: number; y: number })[] = [];
  for (const item of [...news].sort((one, other) => other.at - one.at || (one.id < other.id ? -1 : 1))) {
    const at = flat(item, zoom);
    const near = bubbles.find((bubble) => Math.hypot(bubble.x - at.x, bubble.y - at.y) <= reach);
    if (near) near.news.push(item);
    else bubbles.push({ latitude: item.latitude, longitude: item.longitude, news: [item], ...at });
  }
  return bubbles.map(({ latitude, longitude, news: inside }) => ({ latitude, longitude, news: inside }));
}

/** What a bubble is called (read out, and shown when it is pointed at). */
export function bubbleName(bubble: Bubble): string {
  const [first] = bubble.news;
  const one = `${first.kind}${first.place ? ` ${first.joiner} ${first.place.name}` : ""}${first.fixed ? " (fixed)" : ""}: ${first.title}`;
  return bubble.news.length === 1 ? one : `${bubble.news.length} posts. The newest: ${one}`;
}

/** The one place all of a bubble's posts are from, if they are. */
export function onePlace(news: readonly MapNews[]): { slug: string; name: string } | null {
  const [first] = news;
  if (!first?.place) return null;
  return news.every((item) => item.place?.slug === first.place!.slug) ? first.place : null;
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
  const within = (radius: number) => Math.min(Math.max(radius, NEAREST_RADIUS_KM), RADIUS_MAX_KM);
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
