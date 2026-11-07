"use client";

// How far this phone is from a place, worked out on the phone (the owner's spec, 29 October 2026: "On-scene badge: shows
// when footage was captured near the event location (without exposing exact location)"). The place's point comes from
// the site, where anyone can see it on the map; the phone's position is never sent anywhere, only the distance, and only
// with the post or the "I saw this too" it is for (lib/posts/capture.ts). Each answer is null when it cannot be had: no
// permission, no fix, or a place the map does not know yet.
import { DISTANCE_MAX, metresBetween, type Position } from "@/lib/posts/capture";

/** Whether the phone already lets this site know where it is (so asking would not put up a question). */
export async function positionAllowed(): Promise<boolean> {
  try {
    return (await navigator.permissions.query({ name: "geolocation" })).state === "granted";
  } catch {
    return false;
  }
}

/** Where this phone is now (asking for permission if it has not been given), or null. `maximumAge`: how old a fix may be. */
export function positionNow(maximumAge = 5 * 60_000): Promise<Position | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (found) => resolve({ latitude: found.coords.latitude, longitude: found.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge },
    );
  });
}

/** A place's point on the map, by its name as typed, or null. */
export async function placePoint(name: string): Promise<Position | null> {
  try {
    const answer = await fetch(`/api/places/point?name=${encodeURIComponent(name.trim())}`, { cache: "no-store" });
    if (!answer.ok) return null;
    const point = (await answer.json()) as { latitude: number | null; longitude: number | null };
    return point.latitude !== null && point.longitude !== null ? { latitude: point.latitude, longitude: point.longitude } : null;
  } catch {
    return null;
  }
}

/** How far, in whole metres, this phone is from `point` (a place's, or a post's), or null. */
export async function metresFrom(point: Position | null): Promise<number | null> {
  if (!point) return null;
  const here = await positionNow();
  if (!here) return null;
  const metres = Math.round(metresBetween(here, point));
  return metres <= DISTANCE_MAX ? metres : null;
}
