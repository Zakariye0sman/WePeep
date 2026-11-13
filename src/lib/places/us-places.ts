// The United States' places, for the place autofill (the owner, 13 November 2026: "people should not have to type out
// the entire address or place to get an outcome: it should already know"). The Census Bureau's cities, towns, villages
// and named communities (data/us-places.tsv: public domain), read once, sorted by a plain form of their names, so that
// the places a few letters begin are found at once. "St." and "Saint", "Ft." and "Fort", "Mt." and "Mount" are the same
// to it. Server only. WePeep launches in the United States first, so these are the places it knows before anyone has
// reported from them; a place chosen from here goes on the map at once (lib/posts/create.ts, placeFor).
import { readFileSync } from "node:fs";
import path from "node:path";

import { kmBetween, type Position } from "@/lib/places/news-map";

export type UsPlace = Position & { name: string; state: string; area: number; key: string };

/** A name as it is compared: small letters, no marks, and the short forms written out. */
export function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\bst\.?\s+/g, "saint ")
    .replace(/\bste\.?\s+/g, "sainte ")
    .replace(/\bft\.?\s+/g, "fort ")
    .replace(/\bmt\.?\s+/g, "mount ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** How a place is written when it is chosen: "St. Paul, MN". */
export const usLabel = (place: { name: string; state: string }) => `${place.name}, ${place.state}`;

let loaded: UsPlace[] | null = null;
/** (each word's start, for "Paul" to find "St. Paul" too) */
let byWord: { key: string; place: UsPlace }[] | null = null;

function places(): UsPlace[] {
  if (loaded) return loaded;
  let text = "";
  try {
    text = readFileSync(path.join(process.cwd(), "data", "us-places.tsv"), "utf8");
  } catch {
    text = "";
  }
  loaded = text
    .split("\n")
    .filter((line) => line && !line.startsWith("#"))
    .flatMap((line) => {
      const [name, state, latitude, longitude, area] = line.split("\t");
      const lat = Number(latitude);
      const lon = Number(longitude);
      if (!name || !state || !Number.isFinite(lat) || !Number.isFinite(lon)) return [];
      return [{ name, state, latitude: lat, longitude: lon, area: Number(area) || 0, key: plain(name) }];
    })
    .sort((one, other) => (one.key < other.key ? -1 : one.key > other.key ? 1 : 0));
  byWord = loaded
    .flatMap((place) => place.key.split(" ").slice(1).map((_, index, rest) => ({ key: rest.slice(index).join(" "), place })))
    .sort((one, other) => (one.key < other.key ? -1 : one.key > other.key ? 1 : 0));
  return loaded;
}

/** The first index whose key is not before `prefix` (the list is sorted by key). */
function firstAt<T extends { key: string }>(list: T[], prefix: string): number {
  let [low, high] = [0, list.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (list[middle].key < prefix) low = middle + 1;
    else high = middle;
  }
  return low;
}

/**
 * The places a typed beginning names (of the whole name, or of a later word in it), the nearest first when `near` is
 * given, otherwise the largest. `state`: a state written after a comma ("Springfield, IL") narrows them.
 */
export function usPlacesStarting(typed: string, near: Position | null = null, limit = 8): UsPlace[] {
  const [namePart, statePart] = typed.split(",");
  const prefix = plain(namePart ?? "");
  if (prefix.length < 2) return [];
  const state = (statePart ?? "").trim().toUpperCase();
  const all = places();
  const found = new Map<UsPlace, true>();
  for (let index = firstAt(all, prefix); index < all.length && all[index].key.startsWith(prefix) && found.size < 400; index += 1) found.set(all[index], true);
  const words = byWord ?? [];
  for (let index = firstAt(words, prefix); index < words.length && words[index].key.startsWith(prefix) && found.size < 800; index += 1) found.set(words[index].place, true);
  return [...found.keys()]
    .filter((place) => !state || place.state.startsWith(state))
    .map((place) => ({ place, whole: place.key.startsWith(prefix) ? 0 : 1, away: near ? kmBetween(near, place) : 0 }))
    .sort((one, other) => one.whole - other.whole || (near ? one.away - other.away : other.place.area - one.place.area))
    .slice(0, limit)
    .map((one) => one.place);
}

/** The places within `km` of a spot, the nearest first. */
export function usPlacesNear(spot: Position, km = 40, limit = 8): UsPlace[] {
  return places()
    .filter((place) => Math.abs(place.latitude - spot.latitude) < km / 100 && Math.abs(place.longitude - spot.longitude) < km / 60)
    .map((place) => ({ place, away: kmBetween(spot, place) }))
    .filter((one) => one.away <= km)
    .sort((one, other) => one.away - other.away)
    .slice(0, limit)
    .map((one) => one.place);
}

/** The place a chosen label names ("St. Paul, MN"), or null. */
export function usPlaceByLabel(label: string): UsPlace | null {
  const [name, state] = label.split(",").map((part) => part.trim());
  if (!name || !state) return null;
  const key = plain(name);
  const all = places();
  for (let index = firstAt(all, key); index < all.length && all[index].key === key; index += 1) {
    if (all[index].state === state.toUpperCase()) return all[index];
  }
  return null;
}
