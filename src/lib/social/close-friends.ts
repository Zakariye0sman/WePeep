// Close friends (the owner's spec, 29 October 2026: "Close friends / friends-only sharing"): a list each person keeps
// of people they choose. A story can be for them alone (lib/stories/index.ts): nobody else sees it, or knows it is
// there; for those on the list its ring has a star. Nobody is told they were put on someone's list, or taken off it.
import { db } from "@/lib/db";

export const CLOSE_FRIENDS_MAX = 200;

export class CloseFriendsError extends Error {}

/** Puts someone on one's close friends (by username), or takes them off. Returns whether they are on it now. */
export async function setCloseFriend(userId: string, username: string, on: boolean): Promise<boolean> {
  const name = username.trim().replace(/^@/, "").toLowerCase();
  const friend = await db.user.findFirst({ where: { username: name }, select: { id: true } });
  if (!friend) throw new CloseFriendsError(`There is nobody on Prosophic called @${name}.`);
  if (friend.id === userId) throw new CloseFriendsError("You are always among your own close friends.");
  if (!on) {
    await db.closeFriend.deleteMany({ where: { userId, friendId: friend.id } });
    return false;
  }
  if (await db.block.count({ where: { OR: [{ blockerId: userId, blockedId: friend.id }, { blockerId: friend.id, blockedId: userId }] } })) throw new CloseFriendsError(`@${name} cannot be one of your close friends.`);
  if ((await db.closeFriend.count({ where: { userId } })) >= CLOSE_FRIENDS_MAX) throw new CloseFriendsError(`Your close friends can be ${CLOSE_FRIENDS_MAX} people at most.`);
  await db.closeFriend.upsert({ where: { userId_friendId: { userId, friendId: friend.id } }, create: { userId, friendId: friend.id }, update: {} });
  return true;
}

/** One's close friends, in the order they were added. */
export function closeFriendsOf(userId: string) {
  return db.closeFriend.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { friend: { select: { id: true, username: true, displayName: true } } } });
}
