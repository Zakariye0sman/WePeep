// What official bodies are saying (the owner's spec: "Official alerts", map layers of "closures, outages, warnings",
// "local essentials"), for the first area WePeep is for (the owner, 1 November 2026: the United States, beginning
// with Minnesota). None of these needs a key:
// - warnings from the National Weather Service ("open data, free to use for any purpose");
// - closed roads from MnDOT's work zone feed (public domain, CC0): only where every lane is closed;
// - open emergency shelters from FEMA's shelter system, which is kept in step with the American Red Cross's;
// - earthquakes from the USGS.
// Power outages are not here: there is no free national feed. Neither are hospitals or pharmacies: who is listed, and
// from where, is still to be decided (docs/features/official.md).
//
// The server asks, never the reader's browser, so that none of them learns who is looking. It says a place's fixed
// position at most, rounded, and only to ask for that place's own warnings: never where anyone is. What comes back is
// other people's text: it is shown as text, and never written into a map mark's HTML (components/maps/marks.ts).
//
// A feed that cannot be reached is named (`failed`), because an empty list would otherwise say there is nothing to be
// warned of. What was last read stays, less anything that has ended.
import { CONTACT_EMAIL } from "@/lib/site";

export type OfficialKind = "warning" | "closure" | "shelter" | "earthquake";

export type OfficialItem = {
  id: string;
  kind: OfficialKind;
  title: string;
  detail: string | null;
  /** Who says so. */
  source: string;
  url: string;
  /** Worth interrupting someone for (a Severe or Extreme warning, an earthquake of 5 or more). */
  serious: boolean;
  latitude: number | null;
  longitude: number | null;
  /** When it ends, as an ISO date (none: not said). */
  until: string | null;
  /** What it covers, to draw on the map (the owner's map spec: "outlined area with light hatching"): a warning's area,
   *  or a closed stretch of road, as [longitude, latitude] pairs; none for what is only a spot. */
  shape?: { type: "area" | "line"; points: [number, number][] } | null;
};

export type OfficialReport = { items: OfficialItem[]; failed: string[] };

/** The state read first (each state's road feed is its own), and the box round it, for the earthquakes. */
const STATE = "MN";
const BOX = { south: 43.4, north: 49.5, west: -97.3, east: -89.4 };

const WEATHER = "National Weather Service";
const USER_AGENT = `WePeep/1.0 (+https://prosophic.com; ${CONTACT_EMAIL})`;
const GEOJSON = "application/geo+json, application/json";
const TIMEOUT_MS = 8_000;
const MINUTE = 60_000;
/** How long a feed is left alone after it could not be reached, so that readers are not kept waiting for it each time. */
const RETRY_AFTER = MINUTE;

type Json = Record<string, unknown>;

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const list = (feed: unknown): Json[] => {
  const features = (feed as { features?: unknown } | null)?.features;
  return Array.isArray(features) ? features.filter((one): one is Json => Boolean(one) && typeof one === "object") : [];
};
const ended = (until: string | null, now: Date) => until !== null && new Date(until) <= now;

/** A [longitude, latitude] pair, as all of these feeds give them, if that is what it is. */
function spot(pair: unknown): { latitude: number; longitude: number } | null {
  if (!Array.isArray(pair)) return null;
  const [longitude, latitude] = pair as unknown[];
  if (typeof latitude !== "number" || typeof longitude !== "number" || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude };
}

/** The first spot of a point, a line or a set of points. */
function firstSpot(geometry: unknown) {
  const coordinates = (geometry as { coordinates?: unknown } | null)?.coordinates;
  if (!Array.isArray(coordinates)) return null;
  return spot(coordinates) ?? spot(coordinates[0]);
}

/** The most points a shape keeps (a long one keeps every so many): enough to draw, not a feed's whole weight. */
const SHAPE_POINTS = 160;
const thinned = (points: [number, number][]): [number, number][] => {
  if (points.length <= SHAPE_POINTS) return points;
  const every = Math.ceil(points.length / SHAPE_POINTS);
  return points.filter((_, index) => index % every === 0 || index === points.length - 1);
};

/** A warning's area (a polygon's outer ring) or a closure's road (a line, or the first of several), to draw. */
export function shapeOf(geometry: unknown): OfficialItem["shape"] {
  const shape = geometry as { type?: unknown; coordinates?: unknown } | null;
  const pairs = (list: unknown): [number, number][] => (Array.isArray(list) ? list.flatMap((pair) => { const at = spot(pair); return at ? [[at.longitude, at.latitude] as [number, number]] : []; }) : []);
  if (shape?.type === "Polygon" && Array.isArray(shape.coordinates)) {
    const ring = pairs(shape.coordinates[0]);
    return ring.length >= 3 ? { type: "area", points: thinned(ring) } : null;
  }
  if (shape?.type === "LineString") {
    const line = pairs(shape.coordinates);
    return line.length >= 2 ? { type: "line", points: thinned(line) } : null;
  }
  if (shape?.type === "MultiLineString" && Array.isArray(shape.coordinates)) {
    const line = pairs(shape.coordinates[0]);
    return line.length >= 2 ? { type: "line", points: thinned(line) } : null;
  }
  return null;
}

/** The middle of a warning's shape. Most warnings have none: they are for named areas, and are shown as a list. */
function middleOf(geometry: unknown) {
  const shape = geometry as { type?: unknown; coordinates?: unknown } | null;
  if (shape?.type !== "Polygon" || !Array.isArray(shape.coordinates)) return null;
  const ring = Array.isArray(shape.coordinates[0]) ? (shape.coordinates[0] as unknown[]).flatMap((pair) => spot(pair) ?? []) : [];
  if (!ring.length) return null;
  return { latitude: ring.reduce((sum, one) => sum + one.latitude, 0) / ring.length, longitude: ring.reduce((sum, one) => sum + one.longitude, 0) / ring.length };
}

/** The warnings in force: never a test or an exercise, and never one that has been called off. */
export function warningsFrom(feed: unknown, now = new Date()): OfficialItem[] {
  return list(feed).flatMap((feature) => {
    const about = (feature.properties ?? {}) as Json;
    const id = text(about.id);
    const title = text(about.event);
    const until = text(about.ends) ?? text(about.expires);
    if (about.status !== "Actual" || about.messageType === "Cancel" || !id || !title || ended(until, now)) return [];
    const middle = middleOf(feature.geometry);
    return [{ id: `warning:${id}`, kind: "warning" as const, title, detail: text(about.areaDesc), source: WEATHER, url: "https://www.weather.gov/", serious: about.severity === "Extreme" || about.severity === "Severe", latitude: middle?.latitude ?? null, longitude: middle?.longitude ?? null, until, shape: shapeOf(feature.geometry) }];
  });
}

/** The roads closed now: every lane, begun and not yet over. (Most of the feed is lanes and shoulders.) */
export function closuresFrom(feed: unknown, now = new Date()): OfficialItem[] {
  return list(feed).flatMap((feature) => {
    const about = (feature.properties ?? {}) as Json;
    const core = (about.core_details ?? {}) as Json;
    const from = text(about.start_date);
    const until = text(about.end_date);
    const roads = Array.isArray(core.road_names) ? core.road_names.flatMap((name) => text(name) ?? []) : [];
    if (about.vehicle_impact !== "all-lanes-closed" || !roads.length || (from && new Date(from) > now) || ended(until, now)) return [];
    const where = firstSpot(feature.geometry);
    const direction = text(core.direction);
    const said = text(core.description);
    return [{
      id: `closure:${text(feature.id) ?? `${roads.join("/")}:${from}`}`,
      kind: "closure" as const,
      title: `${roads.join(", ")} closed${direction && /bound$/.test(direction) ? ` ${direction}` : ""}`,
      // ("Closed", as most of them say, would only say the title again)
      detail: said && said.toLowerCase() !== "closed" ? said : null,
      source: "MnDOT",
      url: "https://511mn.org/",
      serious: false,
      latitude: where?.latitude ?? null,
      longitude: where?.longitude ?? null,
      until,
      // (the closed stretch of road, drawn as a grey line: the owner's map spec)
      shape: shapeOf(feature.geometry),
    }];
  });
}

/** The shelters open now. */
export function sheltersFrom(feed: unknown): OfficialItem[] {
  return list(feed).flatMap((feature) => {
    const about = (feature.properties ?? {}) as Json;
    const title = text(about.shelter_name);
    if (!title || about.shelter_status !== "OPEN") return [];
    const where = firstSpot(feature.geometry);
    return [{
      id: `shelter:${String(about.shelter_id ?? about.objectid ?? title)}`,
      kind: "shelter" as const,
      title,
      detail: [about.address, about.city, about.state].flatMap((part) => text(part) ?? []).join(", ") || null,
      source: "FEMA",
      url: "https://www.fema.gov/",
      serious: false,
      latitude: where?.latitude ?? null,
      longitude: where?.longitude ?? null,
      until: null,
    }];
  });
}

/** The last day's earthquakes in the box. */
export function earthquakesFrom(feed: unknown): OfficialItem[] {
  return list(feed).flatMap((feature) => {
    const about = (feature.properties ?? {}) as Json;
    const where = firstSpot(feature.geometry);
    const size = about.mag;
    if (!where || typeof size !== "number" || about.type !== "earthquake") return [];
    if (where.latitude < BOX.south || where.latitude > BOX.north || where.longitude < BOX.west || where.longitude > BOX.east) return [];
    const page = text(about.url);
    return [{ id: `earthquake:${String(feature.id)}`, kind: "earthquake" as const, title: `Magnitude ${size.toFixed(1)} earthquake`, detail: text(about.place), source: "USGS", url: page?.startsWith("https://earthquake.usgs.gov/") ? page : "https://earthquake.usgs.gov/", serious: size >= 5, ...where, until: null }];
  });
}

type Feed = { name: string; url: string; fresh: number; parse: (body: unknown, now: Date) => OfficialItem[]; /** What it answers for a place it does not cover: nothing to say, not a failure. */ notCovered?: number };

const FEEDS: Feed[] = [
  { name: WEATHER, url: `https://api.weather.gov/alerts/active?area=${STATE}`, fresh: 5 * MINUTE, parse: warningsFrom },
  { name: "MnDOT", url: "https://mn.carsprogram.org/carsapi_v1/api/wzdx", fresh: 10 * MINUTE, parse: closuresFrom },
  { name: "FEMA", url: `https://gis.fema.gov/arcgis/rest/services/NSS/OpenShelters/FeatureServer/0/query?where=${encodeURIComponent(`state='${STATE}'`)}&outFields=*&f=geojson`, fresh: 20 * MINUTE, parse: sheltersFrom },
  { name: "USGS", url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson", fresh: 10 * MINUTE, parse: earthquakesFrom },
];

type Held = { at: number; items: OfficialItem[]; missedAt?: number };
const held = new Map<string, Held>();
/** What is being asked for now: everyone waiting for a feed waits for the one question. */
const asking = new Map<string, Promise<OfficialItem[] | null>>();

async function ask(feed: Feed, now: Date): Promise<OfficialItem[] | null> {
  try {
    const answer = await fetch(feed.url, { headers: { "User-Agent": USER_AGENT, Accept: GEOJSON }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (answer.status === feed.notCovered) return [];
    if (!answer.ok) return null;
    return feed.parse(await answer.json(), now);
  } catch {
    return null;
  }
}

async function read(feed: Feed, now: Date): Promise<{ items: OfficialItem[]; failed: boolean }> {
  const have = held.get(feed.url);
  const time = now.getTime();
  const left = (items: OfficialItem[]) => items.filter((item) => !ended(item.until, now));
  if (have && time - have.at < feed.fresh) return { items: left(have.items), failed: false };
  if (have?.missedAt && time - have.missedAt < RETRY_AFTER) return { items: left(have.items), failed: true };
  let waiting = asking.get(feed.url);
  if (!waiting) {
    waiting = ask(feed, now).finally(() => asking.delete(feed.url));
    asking.set(feed.url, waiting);
  }
  const items = await waiting;
  if (items) {
    held.set(feed.url, { at: time, items });
    return { items, failed: false };
  }
  held.set(feed.url, { at: have?.at ?? 0, items: have?.items ?? [], missedAt: time });
  return { items: left(have?.items ?? []), failed: true };
}

const order = (items: OfficialItem[]) => [...items].sort((one, other) => Number(other.serious) - Number(one.serious));

/** Everything official for the first area: for the map (app/api/official). */
export async function officialReport(now = new Date()): Promise<OfficialReport> {
  const answers = await Promise.all(FEEDS.map((feed) => read(feed, now)));
  return { items: order(answers.flatMap((answer) => answer.items)), failed: FEEDS.filter((_, index) => answers[index].failed).map((feed) => feed.name) };
}

/** The warnings in force at a place's position (anywhere in the United States; elsewhere, none). */
export async function warningsFor(place: { latitude: number; longitude: number }, now = new Date()): Promise<OfficialReport> {
  const feed: Feed = { name: WEATHER, url: `https://api.weather.gov/alerts/active?point=${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}`, fresh: 5 * MINUTE, parse: warningsFrom, notCovered: 400 };
  const { items, failed } = await read(feed, now);
  return { items: order(items), failed: failed ? [feed.name] : [] };
}

/** (for the tests: nothing is remembered from one to the next) */
export function forgetOfficial(): void {
  held.clear();
  asking.clear();
}
