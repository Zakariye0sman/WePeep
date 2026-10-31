// Watching a place (the owner's spec, 29 October 2026: "Watch a place: follow a location like home, work or a child's
// school and get alerts for anything nearby"; "Saved places and travel mode: alerts follow you when you're away from
// home"). A place one follows can be watched: each report from it tells them, as a report from their own place does
// (lib/notifications/nearby.ts, three a day at most). Only the places they chose are used, never where they are.
import { db } from "@/lib/db";

/** Watches a place (following it too), or stops watching it (still following it). */
export async function watchPlace(userId: string, locationId: string, on: boolean): Promise<void> {
  if (!(await db.location.count({ where: { id: locationId } }))) return;
  await db.follow.upsert({ where: { followerId_locationId: { followerId: userId, locationId } }, create: { followerId: userId, locationId, alerts: on }, update: { alerts: on } });
}
