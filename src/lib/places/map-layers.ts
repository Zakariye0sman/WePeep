// What the Discover map can show, and how each thing on it looks (the owner's map spec, 8 November 2026;
// docs/plans/map.md steps 3 and 4). In a file of its own, with nothing of the server's in it, so that the map in the
// browser and the server that answers it (lib/places/map-view.ts) reckon alike.
//
// The layers, in the order they are drawn over one another (the first on top): what official bodies warn of, events
// (every report of one thing on one page), reports (with footage and clips), local issues, appeals (a lost or found
// pet, a missing person), gatherings, requests ("What's happening?"), the places the reader watches, and the heat under
// everything. One family of marks: a disc, ringed in the colour of its label as on a card, with its label's own shape
// on it, so that none is told apart by colour alone; a kind other than a report also carries its kind's sign.
import type { MapNews } from "@/lib/places/news-map";

export const MAP_LAYERS = [
  { id: "warnings", label: "Warnings" },
  { id: "events", label: "Events" },
  { id: "reports", label: "Reports" },
  { id: "news", label: "Newsroom stories" },
  { id: "issues", label: "Local issues" },
  { id: "appeals", label: "Appeals" },
  { id: "gatherings", label: "Gatherings" },
  { id: "requests", label: "Requests" },
  { id: "watched", label: "Places you watch" },
  { id: "heat", label: "Heat" },
] as const;
export type MapLayer = (typeof MAP_LAYERS)[number]["id"];
/** The layers a post can be on. */
export type PostLayer = "reports" | "issues" | "appeals" | "gatherings" | "requests";
export const POST_LAYERS: readonly PostLayer[] = ["reports", "issues", "appeals", "gatherings", "requests"];
/** All of them, which is what the map shows until the reader chooses otherwise. */
export const ALL_LAYERS: readonly MapLayer[] = MAP_LAYERS.map((layer) => layer.id);

/** Where a layer is in the order (0: on top). */
export const layerRank = (layer: MapLayer): number => MAP_LAYERS.findIndex((one) => one.id === layer);

/** What layer a post is on: an appeal, a request, a gathering and a local issue are their own; anything else is a report. */
export function layerOf(post: { type: string; appeal?: string | null; asking?: boolean | null; gathering?: boolean | null }): PostLayer {
  if (post.appeal) return "appeals";
  if (post.asking) return "requests";
  if (post.gathering) return "gatherings";
  if (post.type === "LOCAL_ISSUE") return "issues";
  return "reports";
}

/** The label a post shows, as on its card (components/posts/status-label.tsx). */
export type MapLabel = "VERIFIED" | "UNVERIFIED" | "DISPUTED" | "FALSE" | "OPINION";

// ---------------------------------------------------------------- the time

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The times the map can show (the owner's spec: "1 hour to All, default 24 hours"). */
export const MAP_TIMES = [
  { id: "hour", label: "1 hour", span: HOUR },
  { id: "day", label: "24 hours", span: DAY },
  { id: "week", label: "Week", span: 7 * DAY },
  { id: "month", label: "Month", span: 30 * DAY },
  { id: "all", label: "All", span: Infinity },
] as const;
export type MapTime = (typeof MAP_TIMES)[number]["id"];
export const DEFAULT_TIME: MapTime = "day";
export const isMapTime = (value: unknown): value is MapTime => MAP_TIMES.some((one) => one.id === value);
export const spanOf = (time: MapTime): number => MAP_TIMES.find((one) => one.id === time)!.span;

// ---------------------------------------------------------------- a mark

/** A mark's width in pixels, by the evidence behind its post (its visibility score, 0 to 1, as it is: never changed for
 *  the map): from the smallest, with none, to the largest, well supported. */
export const MARK_SMALLEST = 40;
export const MARK_LARGEST = 60;
export function markSize(evidence: number): number {
  const share = Math.min(1, Math.max(0, Number.isFinite(evidence) ? evidence : 0));
  return Math.round(MARK_SMALLEST + (MARK_LARGEST - MARK_SMALLEST) * Math.sqrt(share));
}

/** How strongly a mark is drawn by how old its post is (the owner's map spec: "last hour at full strength, older
 *  reports lighter, so now pops"): in full for an hour, fading to a little over half by a week. */
export function markStrength(ageMs: number): number {
  if (ageMs <= HOUR) return 1;
  if (ageMs >= 7 * DAY) return 0.55;
  return Math.round((1 - (0.45 * Math.log(ageMs / HOUR)) / Math.log(7 * 24)) * 100) / 100;
}

// ---------------------------------------------------------------- what each zoom shows

/**
 * The owner's map spec, "so the map never turns into a cluttered pile of pins": far out, a region shows the heat,
 * events and warnings only; a city, groups with how many they hold; a neighbourhood, each report, local issue, appeal
 * and request; a street, everything, gatherings too. In this site's zoom (one more than Mapbox's for the same view).
 */
export type ZoomBand = "region" | "city" | "neighbourhood" | "street";
export const BAND_FROM = { city: 9, neighbourhood: 13, street: 16 } as const;
export function zoomBand(zoom: number): ZoomBand {
  if (zoom >= BAND_FROM.street) return "street";
  if (zoom >= BAND_FROM.neighbourhood) return "neighbourhood";
  if (zoom >= BAND_FROM.city) return "city";
  return "region";
}
/** A city's groups gather from this far apart on the screen, in pixels (a neighbourhood's: GROUP_REACH). */
export const CITY_REACH = 84;
/** An event is developing while a report of it came in this recently (as a post is: lib/posts/developing.ts). */
export const EVENT_DEVELOPING_MS = 2 * HOUR;

/** A post on the map, with what its mark shows besides where it is (lib/places/map-view.ts). */
export type MapPost = MapNews & {
  layer: PostLayer;
  label: MapLabel;
  /** Its evidence, 0 to 1 (Post.visibilityScore): its mark's size. */
  evidence: number;
  /** Upsetting to see: its picture is blurred on the map. */
  sensitive: boolean;
  /** The event it is part of, if any. */
  incidentId: string | null;
  /** An appeal's kind: a lost or found pet, or a missing person. */
  appeal?: "LOST_PET" | "FOUND_PET" | "MISSING_PERSON" | null;
  /** Its picture or video was recorded with WePeep's camera (the map's "On scene" tick). */
  onScene?: boolean;
  /** Which way WePeep's camera faced as it was recorded, in degrees from north (an event's map draws it as a cone). */
  heading?: number | null;
};

/** A newsroom's story that names a place on the map, at that place (lib/places/map-stories.ts; the owner, 13 November
 *  2026: "newsroom stories can be on the map"). */
export type MapStory = { id: string; title: string; source: string; at: number; place: { slug: string; name: string }; latitude: number; longitude: number };

/** The order things are taken in when they share a mark: the higher layer first, then the newest. */
export function before(one: MapPost, other: MapPost): number {
  return layerRank(one.layer) - layerRank(other.layer) || other.at - one.at || (one.id < other.id ? -1 : 1);
}

/** What a group of posts on the map says, read out as the map moves (the spec: "12 reports in view, 3 verified"). */
export function inViewWords(total: number, verified: number): { phrase: string; values: { count: number; verified: number } } {
  if (total === 0) return { phrase: "Nothing reported in view.", values: { count: 0, verified: 0 } };
  if (total === 1) return { phrase: verified ? "1 report in view, verified." : "1 report in view.", values: { count: 1, verified } };
  return { phrase: verified ? "{count} reports in view, {verified} verified." : "{count} reports in view.", values: { count: total, verified } };
}
