// A local issue marked fixed (the owner, 7 November 2026, as Nextdoor and FixMyStreet do): by its reporter, who can take
// it back. Its card, its page and the map say "Fixed". The people who said they saw it too, or saved it, are told, once;
// for an anonymous issue, not who reported it.
import { db } from "@/lib/db";
import { notify } from "@/lib/notifications";

/** Why it cannot be marked, in a sentence the person can act on. */
export class FixError extends Error {}

export async function markFixed(userId: string, postId: string, fixed: boolean): Promise<void> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, type: true, parentId: true, removedAt: true, appeal: true, anonymous: true, fixedAt: true } });
  // (a lost pet or a missing person is an appeal, closed as found: lib/posts/appeals.ts)
  if (!post || post.authorId !== userId || post.type !== "LOCAL_ISSUE" || post.appeal || post.parentId || post.removedAt) throw new FixError("Only the reporter of a local issue can say it is fixed.");
  if (Boolean(post.fixedAt) === fixed) return;
  await db.post.update({ where: { id: postId }, data: { fixedAt: fixed ? new Date() : null } });
  if (!fixed) return;
  const [saw, saved] = await Promise.all([
    db.vote.findMany({ where: { postId, kind: "CORROBORATE" }, select: { userId: true } }),
    db.save.findMany({ where: { postId }, select: { userId: true } }),
  ]);
  const told = new Set([...saw, ...saved].map((one) => one.userId).filter((id) => id !== userId));
  for (const one of told) await notify({ userId: one, kind: "ISSUE_FIXED", actorId: post.anonymous ? null : userId, postId });
}
