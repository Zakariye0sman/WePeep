// Putting places on the map: finding the centre of a town, city or neighbourhood from its name.
//
// A place is created from the name a reporter types. Its coordinates are looked up afterwards, in the background, with
// OpenStreetMap's search service (Nominatim), one place at a time and never faster than its rules allow (one request a
// second, with this site named in each request). Only the place's NAME is sent: never anything about who typed it.
// What is found is the centre of the place -- never where any reporter stood.
import { db } from "@/lib/db";

const SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "Prosophic/1.0 (+https://prosophic.com; contact@prosophic.com)";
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
