// Told of reports from one's own place (the owner's list, 15 October 2026: "Real-time alerts about things happening near
// you, like the Citizen app"). Whoever asks for it (Settings, "Notifications": User.nearbyAlerts, off unless they do) is
// told of each new report, footage or local issue posted from the place they set as theirs, with the phone
// notification if they turned that on. Never by the place's exact position: the place is the town or neighbourhood
// they chose, and nothing is known of where they are.
//
// Brakes, so that it stays worth having: three a day at most for each person; nothing from an account made in the last
// day (accounts made to fill a place with alarms); nothing from someone they muted or blocked (lib/notifications/index.ts);
// never their own; never a reply. A report does not have to be checked yet to be told of: the post itself says how
// its claims stand.
import { db } from "@/lib/db";
import { notify } from "@/lib/notifications";

/** The background job that tells a new report's place (lib/jobs/handlers.ts). */
export const NEARBY_JOB = "nearby:report";
/** The most one person is told of in a day. */
export const NEARBY_PER_DAY = 3;
/** An account younger than this alerts nobody. */
export const NEARBY_ACCOUNT_HOURS = 24;

const DAY = 86_400_000;

/** Tells the people who asked to be told of reports from this post's place. Gives back how many were told. */
export async function tellNearby(postId: string, now = new Date()): Promise<number> {
  const post = await db.post.findUnique({
    where: { id: postId },
    select: { id: true, authorId: true, locationId: true, parentId: true, removedAt: true, headline: true, body: true, author: { select: { createdAt: true } } },
  });
  if (!post || post.removedAt || post.parentId || !post.locationId) return 0;
  if (now.getTime() - post.author.createdAt.getTime() < NEARBY_ACCOUNT_HOURS * 3_600_000) return 0;
  const people = await db.user.findMany({ where: { homeLocationId: post.locationId, nearbyAlerts: true, id: { not: post.authorId } }, select: { id: true } });
  let told = 0;
  for (const person of people) {
    const today = await db.notification.count({ where: { userId: person.id, kind: "NEARBY", createdAt: { gt: new Date(now.getTime() - DAY) } } });
    if (today >= NEARBY_PER_DAY) continue;
    if (await notify({ userId: person.id, kind: "NEARBY", actorId: post.authorId, postId: post.id, detail: post.headline || post.body })) told += 1;
  }
  return told;
}

/** Whether a person is told of reports from their place. */
export async function setNearbyAlerts(userId: string, on: boolean): Promise<void> {
  await db.user.update({ where: { id: userId }, data: { nearbyAlerts: on } });
}
