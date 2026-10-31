// Slow mode (the owner's spec, 29 October 2026: "Slow mode on heated threads: users can comment once every few
// minutes"; "Slow down on heated threads"). A post's reporter, or a moderator, slows the discussion under it: each
// person may comment once in so many seconds. The reporter is not slowed, and a challenge with evidence never is.
import { db } from "@/lib/db";

/** The choices, in seconds. */
export const SLOW_CHOICES = [60, 300, 900] as const;

export class SlowModeError extends Error {}

/** Whether someone may comment now, and if not how long to wait. Pure, for the tests. */
export function secondsToWait(slowSeconds: number | null, lastCommentAt: Date | null, now: Date): number {
  if (!slowSeconds || !lastCommentAt) return 0;
  return Math.max(0, Math.ceil(slowSeconds - (now.getTime() - lastCommentAt.getTime()) / 1000));
}

export const waitWords = (seconds: number): string => (seconds >= 90 ? `${Math.ceil(seconds / 60)} minutes` : `${seconds} seconds`);

/** Slows a post's discussion, or stops slowing it (null). Its reporter, or a moderator. */
export async function setSlowMode(userId: string, postId: string, seconds: number | null): Promise<void> {
  const [post, person] = await Promise.all([
    db.post.findUnique({ where: { id: postId }, select: { authorId: true, parentId: true } }),
    db.user.findUnique({ where: { id: userId }, select: { role: true } }),
  ]);
  if (!post || post.parentId) throw new SlowModeError("Slow mode is for a post's discussion.");
  if (post.authorId !== userId && person?.role !== "MODERATOR" && person?.role !== "ADMIN") throw new SlowModeError("Only its reporter or a moderator can slow it.");
  if (seconds !== null && !(SLOW_CHOICES as readonly number[]).includes(seconds)) throw new SlowModeError("Choose one of the times.");
  await db.post.update({ where: { id: postId }, data: { slowSeconds: seconds } });
}
