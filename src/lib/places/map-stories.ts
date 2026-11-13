// Newsroom stories on the map (the owner, 13 November 2026: "newsroom stories can be on the map"): of the headlines held
// from GNews and the outlets' own feeds (lib/news), those that name a place already on the map, at that place. A story
// says no place of its own, so it is put where it names one: the longest name of a place on the map that its headline
// or summary has, whole and as written ("Saint Paul", never "Paul"); a story that names none is on Home alone. Read
// again every few minutes at most, whoever asks.
import { db } from "@/lib/db";
import { articleId } from "@/lib/news/service";
import type { MapStory } from "@/lib/places/map-layers";

/** How long what was worked out is kept before it is worked out again. */
const KEEP_MS = 5 * 60_000;
/** Names shorter than this are never looked for in a story: too many words are spelt like them. */
const SHORTEST_NAME = 4;

type Place = { slug: string; name: string; latitude: number; longitude: number };

let kept: { at: number; stories: MapStory[] } | null = null;

const letter = (character: string | undefined) => character !== undefined && /[\p{L}\p{N}]/u.test(character);

/** The place a piece of writing names (the longest name first, so "Port Merrin" before "Merrin"), whole, or null. */
export function placeNamed(text: string, places: readonly Place[]): Place | null {
  const longestFirst = [...places].filter((place) => place.name.trim().length >= SHORTEST_NAME).sort((one, other) => other.name.length - one.name.length);
  for (const place of longestFirst) {
    let from = text.indexOf(place.name);
    while (from !== -1) {
      if (!letter(text[from - 1]) && !letter(text[from + place.name.length])) return place;
      from = text.indexOf(place.name, from + 1);
    }
  }
  return null;
}

type Held = { title?: unknown; description?: unknown; url?: unknown; publishedAt?: unknown; sourceName?: unknown };

/** Every story held that names a place on the map, at that place, newest first. */
export async function storiesOnTheMap(now = new Date()): Promise<MapStory[]> {
  if (kept && now.getTime() - kept.at < KEEP_MS) return kept.stories;
  const [sources, rows] = await Promise.all([
    db.newsSource.findMany({ select: { articles: true } }),
    db.location.findMany({ where: { latitude: { not: null }, longitude: { not: null } }, select: { slug: true, name: true, latitude: true, longitude: true } }),
  ]);
  const places = rows.map((row) => ({ slug: row.slug, name: row.name, latitude: row.latitude!, longitude: row.longitude! }));
  const seen = new Set<string>();
  const stories: MapStory[] = [];
  for (const source of sources) {
    for (const article of Array.isArray(source.articles) ? (source.articles as Held[]) : []) {
      if (typeof article?.url !== "string" || typeof article.title !== "string") continue;
      const id = articleId(article.url);
      if (seen.has(id)) continue;
      seen.add(id);
      const place = placeNamed(`${article.title} ${typeof article.description === "string" ? article.description : ""}`, places);
      if (!place) continue;
      const published = typeof article.publishedAt === "string" ? Date.parse(article.publishedAt) : NaN;
      stories.push({
        id,
        title: article.title,
        source: typeof article.sourceName === "string" ? article.sourceName : "",
        at: Number.isFinite(published) ? published : now.getTime(),
        place: { slug: place.slug, name: place.name },
        latitude: place.latitude,
        longitude: place.longitude,
      });
    }
  }
  stories.sort((one, other) => other.at - one.at);
  kept = { at: now.getTime(), stories };
  return stories;
}

/** For tests: forget what was worked out. */
export function forgetMapStories(): void {
  kept = null;
}
