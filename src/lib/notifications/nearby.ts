// Told of reports from one's own place (the owner's list, 15 October 2026: "Real-time alerts about things happening near
// you, like the Citizen app"). Whoever asks for it (Settings, "Notifications": User.nearbyAlerts, off unless they do) is
// told of each new report, footage or local issue posted from the place they set as theirs, with the phone
// notification if they turned that on. Never by the place's exact position: the place is the town or neighbourhood
// they chose, and nothing is known of where they are.
//
// Since 29 October 2026 (the owner's spec: "Nearby alerts with a distance radius") they can choose how far around their
// place: their place alone, or 5, 10 or 25 km (User.nearbyRadiusKm), measured between the places' points on the map.
//
// Brakes, so that it stays worth having: three a day at most for each person; nothing from an account made in the last
// day (accounts made to fill a place with alarms); nothing from someone they muted or blocked (lib/notifications/index.ts);
// never their own; never a reply. A report does not have to be checked yet to be told of: the post itself says how
// its claims stand.
import { db } from "@/lib/db";
import { placeHeld } from "@/lib/posts/anonymous";
import { notify } from "@/lib/notifications";
import { metresBetween } from "@/lib/posts/capture";

/** How far around their place someone may be told of reports, in kilometres (none: their place alone). */
export const NEARBY_RADII = [5, 10, 25] as const;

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
    select: { id: true, authorId: true, anonymous: true, asking: true, placeShownAt: true, locationId: true, parentId: true, removedAt: true, headline: true, body: true, author: { select: { createdAt: true } }, location: { select: { latitude: true, longitude: true } } },
  });
  if (!post || post.removedAt || post.parentId || !post.locationId) return 0;
  // (sent when its place may be shown, the time this is queued for: lib/posts/anonymous.ts, the place's delay)
  if (placeHeld(post, now)) return 0;
  if (now.getTime() - post.author.createdAt.getTime() < NEARBY_ACCOUNT_HOURS * 3_600_000) return 0;
  // (those whose place it is, and those who chose a radius that reaches it)
  const at = post.location?.latitude != null && post.location.longitude != null ? { latitude: post.location.latitude, longitude: post.location.longitude } : null;
  const wider = at
    ? await db.user.findMany({
        where: { nearbyAlerts: true, nearbyRadiusKm: { not: null }, id: { not: post.authorId }, homeLocationId: { not: post.locationId }, homeLocation: { latitude: { not: null }, longitude: { not: null } } },
        select: { id: true, nearbyRadiusKm: true, homeLocation: { select: { latitude: true, longitude: true } } },
        take: 5000,
      })
    : [];
  const reached = wider.filter((one) => metresBetween(at!, { latitude: one.homeLocation!.latitude!, longitude: one.homeLocation!.longitude! }) <= one.nearbyRadiusKm! * 1000);
  // (and those watching this place, as a place of their own: home, work, a child's school; lib/social/watch.ts)
  const watching = await db.follow.findMany({ where: { locationId: post.locationId, alerts: true, followerId: { not: post.authorId } }, select: { followerId: true } });
  const asked = [...(await db.user.findMany({ where: { homeLocationId: post.locationId, nearbyAlerts: true, id: { not: post.authorId } }, select: { id: true } })), ...reached, ...watching.map((one) => ({ id: one.followerId }))];
  const people = [...new Map(asked.map((one) => [one.id, one])).values()];
  let told = 0;
  for (const person of people) {
    const today = await db.notification.count({ where: { userId: person.id, kind: { in: ["NEARBY", "ASKED_NEARBY"] }, createdAt: { gt: new Date(now.getTime() - DAY) } } });
    if (today >= NEARBY_PER_DAY) continue;
    // (an anonymous report says nobody's name)
    if (await notify({ userId: person.id, kind: post.asking ? "ASKED_NEARBY" : "NEARBY", actorId: post.anonymous ? null : post.authorId, postId: post.id, detail: post.headline || post.body })) told += 1;
  }
  return told;
}

/** Whether a person is told of reports from their place, how far around it, and whether they are asked "Anyone nearby?". */
export async function setNearbyAlerts(userId: string, on: boolean, radiusKm: number | null = null, coverage?: boolean): Promise<void> {
  const radius = NEARBY_RADII.find((one) => one === radiusKm) ?? null;
  await db.user.update({ where: { id: userId }, data: { nearbyAlerts: on, nearbyRadiusKm: radius, ...(coverage === undefined ? {} : { coverageAlerts: coverage }) } });
}
