// Where a post was, in words, when its reporter shared exactly where: the street, the neighbourhood, the town (the
// owner, 14 October 2026: "it should be like places not coordinates"). Looked up in the background once the post is
// made (lib/places/geocode.ts: spotName) and kept with it (Post.preciseLabel): pages show the words, never the numbers.
import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs/queue";
import { spotName, type NearestLookup } from "@/lib/places/geocode";

export const SPOT_JOB = "post:spot";

/** Queues the lookup for a post (once). */
export const queueSpotName = (postId: string) => enqueue(SPOT_JOB, { postId }, { dedupeKey: postId });

/** The job: the words for a post's exact position, kept with it. When nothing is named there, it keeps "" (looked up, nothing found). */
export async function nameTheSpot(postId: string, lookup?: NearestLookup): Promise<void> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { preciseLocationOptIn: true, preciseLatitude: true, preciseLongitude: true, preciseLabel: true } });
  if (!post || !post.preciseLocationOptIn || post.preciseLatitude === null || post.preciseLongitude === null || post.preciseLabel !== null) return;
  const words = await spotName(post.preciseLatitude, post.preciseLongitude, lookup);
  await db.post.update({ where: { id: postId }, data: { preciseLabel: words ?? "" } });
}

/** Posts with an exact position not yet put into words (made before this was built, or whose lookup gave up): queued, a few at a time. */
export async function queueUnnamedSpots(limit = 20): Promise<number> {
  const posts = await db.post.findMany({ where: { preciseLocationOptIn: true, preciseLatitude: { not: null }, preciseLongitude: { not: null }, preciseLabel: null, removedAt: null }, select: { id: true }, take: limit });
  let queued = 0;
  for (const post of posts) if (await queueSpotName(post.id)) queued += 1;
  return queued;
}
