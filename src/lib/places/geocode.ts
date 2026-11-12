// Putting places on the map: finding the centre of a town, city or neighbourhood from its name.
//
// A place is created from the name a reporter types. Its coordinates are looked up afterwards, in the background, with
// OpenStreetMap's search service (Nominatim), one place at a time and never faster than its rules allow (one request a
// second, with this site named in each request). Only the place's NAME is sent: never anything about who typed it.
// What is found is the centre of the place -- never where any reporter stood.
//
// The other way round (nearestPlaceName): when someone joining taps "Use my current location", their device's position
// is rounded to about a kilometre here, sent to the same service to learn which town or city it is in, and forgotten.
// Only the place's name is kept, and only if they save it.
import { db } from "@/lib/db";

const SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const REVERSE_URL = "https://nominatim.openstreetmap.org/reverse";
export const USER_AGENT = "WePeep/1.0 (+https://prosophic.com; contact@prosophic.com)";
const TIMEOUT_MS = 10_000;
/** OpenStreetMap's search service asks for at most one request a second; this stays well under it. */
const SECONDS_BETWEEN = 2;
/** A place whose name found nothing is not looked up again for this long. */
const RETRY_NOT_FOUND_DAYS = 30;

export type Found = { latitude: number; longitude: number; region: string | null; country: string | null } | null;
export type Lookup = (name: string) => Promise<Found>;

/** One search for a place's name. Null when nothing was found; throws when the service could not be asked. */
export const nominatim: Lookup = async (name) => {
  const query = new URLSearchParams({ q: name, format: "jsonv2", limit: "1", addressdetails: "1" });
  const response = await fetch(`${SEARCH_URL}?${query}`, { headers: { "User-Agent": USER_AGENT, Accept: "application/json", "Accept-Language": "en" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`the map search answered ${response.status}`);
  return readNominatim(await response.json());
};

/** What the search service sent, as a place's centre and the names of its region and country. */
export function readNominatim(data: unknown): Found {
  const first = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
  if (!first) return null;
  const latitude = Number(first.lat);
  const longitude = Number(first.lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  const address = (first.address ?? {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim().slice(0, 80) : null);
  return { latitude, longitude, region: text(address.state) ?? text(address.county) ?? text(address.region), country: text(address.country) };
}

let lastAsked = 0;

/**
 * Looks up the next place that has not been looked up yet (or whose name found nothing a good while ago). Called by the
 * background worker; returns whether it looked one up. Never more often than SECONDS_BETWEEN.
 */
export async function geocodeDue(lookup: Lookup = nominatim, now: () => number = Date.now): Promise<boolean> {
  if (now() - lastAsked < SECONDS_BETWEEN * 1000) return false;
  const retryBefore = new Date(now() - RETRY_NOT_FOUND_DAYS * 86_400_000);
  const place = await db.location.findFirst({
    where: { OR: [{ geocodedAt: null }, { latitude: null, geocodedAt: { lt: retryBefore } }] },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, region: true, country: true, parent: { select: { name: true } } },
  });
  if (!place) return false;
  lastAsked = now();
  let found: Found = null;
  try {
    // (a neighbourhood is looked up within the place it belongs to)
    found = await lookup([place.name, place.parent?.name, place.region, place.country].filter(Boolean).join(", "));
  } catch (error) {
    console.error("[map] a place could not be looked up just now", error);
    return false;   // (asked again later: geocodedAt is not set)
  }
  await db.location.update({
    where: { id: place.id },
    data: found
      ? { latitude: found.latitude, longitude: found.longitude, region: place.region ?? found.region, country: place.country ?? found.country, geocodedAt: new Date(now()) }
      : { geocodedAt: new Date(now()) },
  });
  return true;
}

/** For tests: forget when the service was last asked. */
export function resetGeocodePacing(): void {
  lastAsked = 0;
}

// ---------------------------------------------------------------- from a position to a place's name

export type NearestLookup = (latitude: number, longitude: number) => Promise<string | null>;

/** A position rounded to `places` decimal places, or null if it is not one. */
function roundedPosition(latitude: unknown, longitude: unknown, places: number): { latitude: number; longitude: number } | null {
  if (typeof latitude !== "number" || typeof longitude !== "number" || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  const round = (value: number) => Math.round(value * 10 ** places) / 10 ** places;
  return { latitude: round(latitude), longitude: round(longitude) };
}

/** A position rounded to two decimal places (about a kilometre): all that leaves this server to find a town. Null if it is not one. */
export function roughPosition(latitude: unknown, longitude: unknown): { latitude: number; longitude: number } | null {
  return roundedPosition(latitude, longitude, 2);
}

/** A position rounded to four decimal places (about ten metres): what is sent to name the street a post was on. */
export function closePosition(latitude: unknown, longitude: unknown): { latitude: number; longitude: number } | null {
  return roundedPosition(latitude, longitude, 4);
}

/** The town or city the search service says a position is in (the most local named settlement it gives). */
export function readNominatimReverse(data: unknown): string | null {
  if (!data || typeof data !== "object" || "error" in data) return null;
  const address = ((data as Record<string, unknown>).address ?? {}) as Record<string, unknown>;
  for (const key of ["city", "town", "village", "municipality", "suburb", "city_district", "county"]) {
    const value = address[key];
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 80);
  }
  return null;
}

/**
 * Where an exact position is, in the words people use: its street (or square, or park), its neighbourhood, its town.
 * Never a house number or a building's name.
 */
export function readNominatimSpot(data: unknown): string | null {
  if (!data || typeof data !== "object" || "error" in data) return null;
  const address = ((data as Record<string, unknown>).address ?? {}) as Record<string, unknown>;
  const first = (keys: string[]) => {
    for (const key of keys) {
      const value = address[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
    return null;
  };
  const parts = [first(["road", "pedestrian", "square", "park"]), first(["neighbourhood", "quarter", "suburb", "city_district"]), first(["city", "town", "village", "municipality", "county"])];
  const words = [...new Set(parts.filter((part): part is string => part !== null))];
  return words.length ? words.join(", ").slice(0, 120) : null;
}

/** One reverse search, at the level of streets. Throws when the service could not be asked. */
export const nominatimSpot: NearestLookup = async (latitude, longitude) => {
  const query = new URLSearchParams({ lat: String(latitude), lon: String(longitude), format: "jsonv2", zoom: "17", addressdetails: "1" });
  const response = await fetch(`${REVERSE_URL}?${query}`, { headers: { "User-Agent": USER_AGENT, Accept: "application/json", "Accept-Language": "en" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`the map search answered ${response.status}`);
  return readNominatimSpot(await response.json());
};

/** One reverse search, at the level of towns and cities. Throws when the service could not be asked. */
export const nominatimReverse: NearestLookup = async (latitude, longitude) => {
  const query = new URLSearchParams({ lat: String(latitude), lon: String(longitude), format: "jsonv2", zoom: "10", addressdetails: "1" });
  const response = await fetch(`${REVERSE_URL}?${query}`, { headers: { "User-Agent": USER_AGENT, Accept: "application/json", "Accept-Language": "en" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`the map search answered ${response.status}`);
  return readNominatimReverse(await response.json());
};

const REVERSE_GAP_MS = 1_100;
const REVERSE_MAX_WAITING = 10;
let reverseTurn: Promise<void> = Promise.resolve();
let reverseAskedAt = 0;
let reverseWaiting = 0;

/** Too many reverse searches are waiting their turn: try again later. */
export class SearchBusy extends Error {}

/** A reverse search in its turn: one at a time for the whole site, a little over a second apart, as the service asks. */
async function inTurn(ask: () => Promise<string | null>): Promise<string | null> {
  if (reverseWaiting >= REVERSE_MAX_WAITING) throw new SearchBusy("the map search is busy");
  reverseWaiting += 1;
  const turn = reverseTurn.then(async () => {
    const wait = reverseAskedAt + REVERSE_GAP_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    reverseAskedAt = Date.now();
  });
  reverseTurn = turn;
  try {
    await turn;
    return await ask();
  } finally {
    reverseWaiting -= 1;
  }
}

/**
 * The name of the town or city at a position a device gave, or null when none was found (or too many people are
 * asking at once). The position is rounded before it is sent, in its turn; it is not stored or logged. Throws when
 * the position is not one.
 */
export async function nearestPlaceName(latitude: unknown, longitude: unknown, lookup: NearestLookup = nominatimReverse): Promise<string | null> {
  const rough = roughPosition(latitude, longitude);
  if (!rough) throw new Error("not a position");
  try {
    return await inTurn(() => lookup(rough.latitude, rough.longitude));
  } catch {
    return null;
  }
}

/**
 * The words for a post's exact position (the street, the neighbourhood, the town), for a reporter who chose to share
 * it: the post shows that position anyway. Sent to about ten metres, in its turn. Null when nothing is named there;
 * throws when the service could not be asked or is busy, so the asking can be tried again.
 */
export async function spotName(latitude: unknown, longitude: unknown, lookup: NearestLookup = nominatimSpot): Promise<string | null> {
  const close = closePosition(latitude, longitude);
  if (!close) throw new Error("not a position");
  return inTurn(() => lookup(close.latitude, close.longitude));
}
