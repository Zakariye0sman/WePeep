// The bell on a profile (the owner, 5 November 2026, as X, Instagram and YouTube have it): someone who follows a person
// may also be told each time they post (Follow.alerts, as watching a place is for a place: lib/social/watch.ts).
// Brakes, as for reports from one's place: a few a day from one person at most; never a reply; never an anonymous post
// (who posted it is exactly what the bell would say); with a place's delay, not until the place is shown.
import { db } from "@/lib/db";
import { placeHeld } from "@/lib/posts/anonymous";
import { notify } from "@/lib/notifications";

/** The background job that rings the bells for a new post (lib/jobs/handlers.ts). */
export const FOLLOWED_JOB = "follow:posted";
/** The most one follower is told of one person's posts in a day. */
export const BELL_PER_DAY = 5;

const DAY = 86_400_000;

/** Turns the bell on or off for someone one follows. Whether it is on now (never for someone not followed). */
export async function setBell(followerId: string, userId: string, on: boolean): Promise<boolean> {
  const done = await db.follow.updateMany({ where: { followerId, userId }, data: { alerts: on } });
  return on && done.count > 0;
}

/** Whether anyone has a bell on for this person: when nobody has, a new post queues nothing. */
export const anyBellFor = async (userId: string): Promise<boolean> => (await db.follow.count({ where: { userId, alerts: true } })) > 0;

/** Tells the followers with the bell on of this new post. Gives back how many were told. */
export async function ringBells(postId: string, now = new Date()): Promise<number> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { id: true, authorId: true, anonymous: true, parentId: true, removedAt: true, placeShownAt: true, headline: true, body: true } });
  if (!post || post.removedAt || post.parentId || post.anonymous || placeHeld(post, now)) return 0;
  const followers = await db.follow.findMany({ where: { userId: post.authorId, alerts: true }, select: { followerId: true }, take: 5000 });
  let told = 0;
  for (const { followerId } of followers) {
    const today = await db.notification.count({ where: { userId: followerId, kind: "FOLLOWED_POSTED", actorId: post.authorId, createdAt: { gt: new Date(now.getTime() - DAY) } } });
    if (today >= BELL_PER_DAY) continue;
    if (await notify({ userId: followerId, kind: "FOLLOWED_POSTED", actorId: post.authorId, postId: post.id, detail: post.headline || post.body })) told += 1;
  }
  return told;
}
