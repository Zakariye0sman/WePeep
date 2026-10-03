// Likes, "this evidence helped", and following.
//
// A like on a post is counted and shown, and that is all: nothing that ranks posts reads it. "This evidence helped" is a
// vote on one piece of evidence; it nudges that evidence's weight within a small fixed range (lib/ranking.ts) and is
// the only vote that reaches a post's visibility.
import { refreshPostScore } from "@/lib/claims/refresh";
import { db } from "@/lib/db";
import { notify } from "@/lib/notifications";

/** Likes or unlikes a post. Returns whether it is now liked. No score is touched. */
export async function toggleLike(userId: string, postId: string): Promise<boolean> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { removedAt: true } });
  if (!post || post.removedAt) return false;
  const existing = await db.vote.findFirst({ where: { userId, kind: "LIKE", postId }, select: { id: true } });
  if (existing) {
    await db.vote.delete({ where: { id: existing.id } });
    return false;
  }
  await db.vote.create({ data: { userId, kind: "LIKE", postId } });
  return true;
}

/** Marks a piece of evidence (or counter-evidence) as having helped, or takes the mark back. Nobody marks their own. */
export async function toggleHelpful(userId: string, target: { evidenceId: string } | { counterEvidenceId: string }): Promise<boolean> {
  const supporting = "evidenceId" in target;
  const row = supporting
    ? await db.evidence.findUnique({ where: { id: target.evidenceId }, select: { submittedById: true, claim: { select: { postId: true } } } })
    : await db.counterEvidence.findUnique({ where: { id: target.counterEvidenceId }, select: { submittedById: true, claim: { select: { postId: true } } } });
  if (!row || row.submittedById === userId) return false;
  const where = supporting ? { userId, kind: "HELPFUL_EVIDENCE" as const, evidenceId: target.evidenceId } : { userId, kind: "HELPFUL_EVIDENCE" as const, counterEvidenceId: target.counterEvidenceId };
  const existing = await db.vote.findFirst({ where, select: { id: true } });
  if (existing) await db.vote.delete({ where: { id: existing.id } });
  else await db.vote.create({ data: where });
  if (supporting) await refreshPostScore(row.claim.postId);   // (only supporting evidence carries weight in the score)
  return !existing;
}

export type FollowTarget = { userId: string } | { locationId: string } | { topicId: string };

/** Follows or unfollows a person, a place or a topic. Returns whether it is now followed. */
export async function toggleFollow(followerId: string, target: FollowTarget): Promise<boolean> {
  if ("userId" in target && target.userId === followerId) return false;
  const existing = await db.follow.findFirst({ where: { followerId, ...target }, select: { id: true } });
  if (existing) {
    await db.follow.delete({ where: { id: existing.id } });
    return false;
  }
  const exists =
    "userId" in target ? await db.user.count({ where: { id: target.userId } })
    : "locationId" in target ? await db.location.count({ where: { id: target.locationId } })
    : await db.topic.count({ where: { id: target.topicId } });
  if (!exists) return false;
  await db.follow.create({ data: { followerId, ...target } });
  if ("userId" in target) await notify({ userId: target.userId, kind: "FOLLOW", actorId: followerId });
  return true;
}
