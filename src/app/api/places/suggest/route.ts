// Places to suggest as someone types where something is (components/places/place-input.tsx; the owner, 13 November 2026:
// "people should not have to type out the entire address or place ... it should already know"). Before anything is
// typed: their own place, the places they posted from lately, and the places near their own. As they type: the places on
// WePeep and the United States' cities and towns (lib/places/us-places.ts) that the letters begin, the nearest to their
// place first. Their position is never asked for here: a phone that may say where it is sorts what comes back itself.
import { getViewer } from "@/lib/accounts/session";
import { db } from "@/lib/db";
import { addressKey, allowed } from "@/lib/moderation/limits";
import { kmBetween, type Position } from "@/lib/places/news-map";
import { plain, usLabel, usPlacesNear, usPlacesStarting } from "@/lib/places/us-places";

/** A place to suggest: what is written when it is chosen, why it is suggested, how far it is from their own place (km), its
 *  state (a city or town of the United States), and where it is. */
export type PlaceSuggestion = { label: string; why: "home" | "recent" | "near" | "known" | "census"; km: number | null; state: string | null; latitude: number | null; longitude: number | null; slug: string | null };

const MAX = 8;
const NEAR_KM = 40;
const RECENT_DAYS = 60;

const at = (place: { latitude: number | null; longitude: number | null }): Position | null =>
  place.latitude !== null && place.longitude !== null ? { latitude: place.latitude, longitude: place.longitude } : null;
const away = (from: Position | null, to: Position | null) => (from && to ? kmBetween(from, to) : null);
const rounded = (km: number | null) => (km === null ? null : Math.round(km * 10) / 10);

export async function GET(request: Request) {
  const viewer = await getViewer();
  const who = viewer?.id ?? addressKey(request.headers);
  if (who && !allowed("suggest", who)) return Response.json({ places: [] }, { status: 429 });
  const typed = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  const me = viewer ? await db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { slug: true, name: true, latitude: true, longitude: true } } } }) : null;
  const home = me?.homeLocation ?? null;
  const homeAt = home ? at(home) : null;
  const list: PlaceSuggestion[] = [];
  const seen = new Set<string>();
  const add = (one: PlaceSuggestion) => {
    const key = plain(one.label);
    if (seen.has(key) || list.length >= MAX) return;
    seen.add(key);
    list.push(one);
  };

  if (!typed) {
    if (home) add({ label: home.name, why: "home", km: null, state: null, latitude: home.latitude, longitude: home.longitude, slug: home.slug });
    if (viewer) {
      const lately = await db.post.findMany({
        where: { authorId: viewer.id, locationId: { not: null }, createdAt: { gte: new Date(Date.now() - RECENT_DAYS * 86_400_000) } },
        orderBy: { createdAt: "desc" },
        take: 40,
        select: { location: { select: { slug: true, name: true, latitude: true, longitude: true } } },
      });
      for (const { location } of lately) if (location) add({ label: location.name, why: "recent", km: rounded(away(homeAt, at(location))), state: null, latitude: location.latitude, longitude: location.longitude, slug: location.slug });
    }
    if (homeAt) {
      const known = await db.location.findMany({
        where: { latitude: { gte: homeAt.latitude - 0.4, lte: homeAt.latitude + 0.4 }, longitude: { gte: homeAt.longitude - 0.6, lte: homeAt.longitude + 0.6 } },
        take: 50,
        select: { slug: true, name: true, latitude: true, longitude: true },
      });
      const nearby = known.map((place) => ({ place, km: away(homeAt, at(place)) ?? Infinity })).filter((one) => one.km <= NEAR_KM).sort((one, other) => one.km - other.km);
      for (const { place, km } of nearby) add({ label: place.name, why: "near", km: rounded(km), state: null, latitude: place.latitude, longitude: place.longitude, slug: place.slug });
      for (const place of usPlacesNear(homeAt, NEAR_KM, MAX)) add({ label: usLabel(place), why: "near", km: rounded(kmBetween(homeAt, place)), state: place.state, latitude: place.latitude, longitude: place.longitude, slug: null });
    }
    return Response.json({ places: list }, { headers: { "Cache-Control": "private, no-store" } });
  }

  // (the places on WePeep the letters begin, or begin a word of; then the country's cities and towns)
  const known = await db.location.findMany({
    where: { OR: [{ name: { startsWith: typed, mode: "insensitive" } }, { name: { contains: ` ${typed}`, mode: "insensitive" } }] },
    take: 12,
    select: { slug: true, name: true, latitude: true, longitude: true },
  });
  const ranked = known.map((place) => ({ place, km: away(homeAt, at(place)) })).sort((one, other) => (one.km ?? 1e9) - (other.km ?? 1e9));
  for (const { place, km } of ranked) add({ label: place.name, why: "known", km: rounded(km), state: null, latitude: place.latitude, longitude: place.longitude, slug: place.slug });
  for (const place of usPlacesStarting(typed, homeAt, MAX * 2)) {
    // (one already on WePeep, near enough, is that one, not a second of the same name)
    const same = known.some((one) => plain(one.name) === place.key && (at(one) === null || kmBetween(at(one)!, place) < 30));
    if (same) continue;
    add({ label: usLabel(place), why: "census", km: rounded(away(homeAt, place)), state: place.state, latitude: place.latitude, longitude: place.longitude, slug: null });
  }
  return Response.json({ places: list }, { headers: { "Cache-Control": "private, no-store" } });
}
