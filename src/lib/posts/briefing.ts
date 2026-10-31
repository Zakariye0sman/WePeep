// The daily briefing (the owner's spec, 29 October 2026: "Daily briefing: a short morning or evening digest of local
// and followed stories"). `/briefing`: the reports of the last day from the person's own place and the people, places
// and communities they follow, verified ones first, then the best evidenced, at most BRIEFING_POSTS, and what is
// still developing. With nothing of their own to go on, the day's verified reports. Asked for in Settings, a
// notification says it is ready at the hour they chose, once a day, in their own time (sendBriefings, hourly).
import { db } from "@/lib/db";
import { quietFor, quietWhere } from "@/lib/moderation/mutes";
import { notify } from "@/lib/notifications";
import { hourIn } from "@/lib/notifications/quiet";
import { hideWhoAndWhere, placeShown } from "@/lib/posts/anonymous";
import { cardSelect, type PostCard } from "@/lib/posts/queries";

export const BRIEFING_POSTS = 8;
const LOOKED_AT = 200;
/** It is not sent again within this long of the last one. */
const BRIEFED_HOURS = 20;

/** The order a briefing is in: verified first, then disputed and unverified by their evidence, the newest first. */
export function briefingOrder(posts: readonly PostCard[]): PostCard[] {
  const rank = (post: PostCard) => (post.status === "VERIFIED" ? 0 : 1);
  return [...posts].sort((a, b) => rank(a) - rank(b) || b.visibilityScore - a.visibilityScore || b.createdAt.getTime() - a.createdAt.getTime());
}

/** The briefing for someone (null: someone signed out, who is given the day's verified reports). */
export async function briefingFor(viewerId: string | null, now = new Date()): Promise<{ posts: PostCard[]; own: boolean }> {
  const since = new Date(now.getTime() - 86_400_000);
  const live = { parentId: null, removedAt: null, createdAt: { gt: since }, status: { not: "FALSE" as const } };
  const quiet = await quietFor(viewerId);
  const keep = { AND: [placeShown(now), quietWhere(quiet)] };
  let posts: PostCard[] = [];
  if (viewerId) {
    const [me, follows, joined] = await Promise.all([
      db.user.findUnique({ where: { id: viewerId }, select: { homeLocationId: true } }),
      db.follow.findMany({ where: { followerId: viewerId, OR: [{ userId: { not: null } }, { locationId: { not: null } }] }, select: { userId: true, locationId: true } }),
      db.communityMember.findMany({ where: { userId: viewerId }, select: { communityId: true } }),
    ]);
    const people = follows.flatMap((one) => (one.userId ? [one.userId] : []));
    const places = [...follows.flatMap((one) => (one.locationId ? [one.locationId] : [])), ...(me?.homeLocationId ? [me.homeLocationId] : [])];
    const communities = joined.map((one) => one.communityId);
    if (people.length || places.length || communities.length) {
      posts = await db.post.findMany({
        where: { AND: [{ ...live, OR: [{ authorId: { in: people }, anonymous: false }, { locationId: { in: places } }, { communityId: { in: communities } }] }, keep] },
        orderBy: { createdAt: "desc" },
        take: LOOKED_AT,
        select: cardSelect,
      });
    }
  }
  const own = posts.length > 0;
  if (!own) posts = await db.post.findMany({ where: { AND: [{ ...live, status: "VERIFIED" }, keep] }, orderBy: { createdAt: "desc" }, take: LOOKED_AT, select: cardSelect });
  return { posts: hideWhoAndWhere(briefingOrder(posts).slice(0, BRIEFING_POSTS), viewerId, now), own };
}

/** Tells the people whose hour it is that their briefing is ready. Run hourly (lib/site/housekeeping.ts). */
export async function sendBriefings(now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - BRIEFED_HOURS * 3_600_000);
  const people = await db.user.findMany({ where: { briefingHour: { not: null }, OR: [{ briefedAt: null }, { briefedAt: { lt: before } }] }, select: { id: true, briefingHour: true, briefingZone: true } });
  let told = 0;
  for (const person of people) {
    if (hourIn(person.briefingZone, now) !== person.briefingHour) continue;
    await db.user.update({ where: { id: person.id }, data: { briefedAt: now } });
    if (await notify({ userId: person.id, kind: "BRIEFING" })) told += 1;
  }
  return told;
}
