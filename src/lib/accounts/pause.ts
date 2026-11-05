// Pausing an account (the owner's list, 5 November 2026: "Pausing an account", a break without deleting anything).
// Settings, Account: while it is paused (User.pausedAt), the profile shows only that it is paused, the person is not
// found by a search for people, and their posts are out of sight, kept as a post its author hid is (removedAt set,
// with the reason PAUSED: lib/posts/hidden.ts), so that every feed, page, count and search leaves them out. Replies
// stay in their threads, as they do when posts are hidden. Nothing is deleted.
//
// Pausing signs them out on that device. Signing in again brings everything back as it was (auth.ts, events), and so
// does "Come back" on their profile or in Settings, for an account still signed in elsewhere. While it is paused
// it posts nothing (lib/posts/create.ts).
import { db } from "@/lib/db";

/** What posting while paused says. */
export const PAUSED_SAY = "Your account is paused. Come back first (Settings, Account), and then post.";

/** Pauses one's account. How many posts went out of sight. */
export async function pauseAccount(userId: string, now = new Date()): Promise<number> {
  const [, hidden] = await db.$transaction([
    db.user.updateMany({ where: { id: userId, pausedAt: null }, data: { pausedAt: now } }),
    db.post.updateMany({ where: { authorId: userId, parentId: null, removedAt: null }, data: { removedAt: now, removedById: userId, removalReason: "PAUSED" } }),
  ]);
  return hidden.count;
}

/** Brings a paused account back: its posts as they were. How many came back; null (and nothing done) if it was not paused. */
export async function unpauseAccount(userId: string): Promise<number | null> {
  const paused = await db.user.findUnique({ where: { id: userId }, select: { pausedAt: true } });
  if (!paused?.pausedAt) return null;
  const [, shown] = await db.$transaction([
    db.user.update({ where: { id: userId }, data: { pausedAt: null } }),
    db.post.updateMany({ where: { authorId: userId, removalReason: "PAUSED" }, data: { removedAt: null, removedById: null, removalReason: null } }),
  ]);
  return shown.count;
}
