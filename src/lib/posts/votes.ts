// Likes, reposts, "this evidence helped", and following.
//
// A like on a post is counted and shown, and that is all: nothing that ranks posts reads it. A repost lists the post on
// the reposter's profile and, in Following, for the people who follow them (lib/posts/queries.ts); nothing that ranks
// posts reads it either. "This evidence helped" is a vote on one piece of evidence; it nudges that evidence's weight
// within a small fixed range (lib/posts/ranking.ts) and is the only vote that reaches a post's visibility.
//
// Each of these can be done and undone as often as a person likes, which is also how a program would flood someone
// with notices: so each is counted (lib/moderation/limits.ts: a `LimitError` when someone is far past what a person does), and
// a like, a repost or a follow is told to the person it concerns ONCE, however often it is taken back and made again.
import { refreshPostScore } from "@/lib/claims/refresh";
import { db } from "@/lib/db";
import { take } from "@/lib/moderation/limits";
import { notify } from "@/lib/notifications";
import { tagOfAddress } from "@/lib/posts/tags";

/** Which of these posts the person likes. */
export async function likedAmong(userId: string | null | undefined, postIds: string[]): Promise<Set<string>> {
  if (!userId || postIds.length === 0) return new Set();
  const likes = await db.vote.findMany({ where: { userId, kind: "LIKE", postId: { in: postIds } }, select: { postId: true } });
  return new Set(likes.map((like) => like.postId as string));
}

/**
 * Likes or unlikes a post. Returns whether it is now liked. No score is touched. `want`: true only ever likes (a double
 * tap on a picture or a video), false only ever takes a like back; without it, the like is switched (the Like button).
 */
/** `at`: when it was tapped, for a like tapped with no connection and sent later (app/api/taps/route.ts). */
export async function toggleLike(userId: string, postId: string, want?: boolean, at?: Date): Promise<boolean> {
  take("like", userId);
  const post = await db.post.findUnique({ where: { id: postId }, select: { removedAt: true, authorId: true } });
  if (!post || post.removedAt) return false;
  const existing = await db.vote.findFirst({ where: { userId, kind: "LIKE", postId }, select: { id: true } });
  if (existing) {
    if (want === true) return true;   // (asked to like what is liked already, as a second double tap does: it stays)
    await db.vote.delete({ where: { id: existing.id } });
    return false;
  }
  if (want === false) return false;
  await db.vote.create({ data: { userId, kind: "LIKE", postId, ...(at ? { createdAt: at } : {}) } });
  const told = await db.notification.findFirst({ where: { userId: post.authorId, kind: "LIKE", actorId: userId, postId }, select: { id: true } });
  if (!told) await notify({ userId: post.authorId, kind: "LIKE", actorId: userId, postId });
  return true;
}

/**
 * Reposts a post, or takes the repost back. Returns whether it is now reposted. A post of its own (not a reply), still
 * there, and somebody else's: nobody reposts what they wrote themselves. No score is touched.
 */
export async function toggleRepost(userId: string, postId: string): Promise<boolean> {
  take("repost", userId);
  const post = await db.post.findUnique({ where: { id: postId }, select: { removedAt: true, parentId: true, authorId: true } });
  if (!post || post.removedAt || post.parentId || post.authorId === userId) return false;
  const existing = await db.vote.findFirst({ where: { userId, kind: "REPOST", postId }, select: { id: true } });
  if (existing) {
    await db.vote.delete({ where: { id: existing.id } });
    return false;
  }
  await db.vote.create({ data: { userId, kind: "REPOST", postId } });
  // (its author is told once: taking a repost back and making it again does not tell them again)
  const told = await db.notification.findFirst({ where: { userId: post.authorId, kind: "REPOST", actorId: userId, postId }, select: { id: true } });
  if (!told) await notify({ userId: post.authorId, kind: "REPOST", actorId: userId, postId });
  return true;
}

/** Marks a piece of evidence (or counter-evidence) as having helped, or takes the mark back. Nobody marks their own. */
export async function toggleHelpful(userId: string, target: { evidenceId: string } | { counterEvidenceId: string }): Promise<boolean> {
  take("helpful", userId);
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

export type FollowTarget = { userId: string } | { locationId: string } | { tag: string };

/**
 * Follows or unfollows a person, a place or a hashtag (as it is kept: lib/posts/tags.ts). Returns whether it is now
 * followed. `want`: only follow (true) or only unfollow (false), as a follow tapped with no connection says; `at`: when.
 */
export async function toggleFollow(followerId: string, target: FollowTarget, want?: boolean, at?: Date): Promise<boolean> {
  if ("userId" in target && target.userId === followerId) return false;
  // (an account made today may follow a third as many in an hour: accounts made to follow are how follower counts are faked)
  const follower = await db.user.findUnique({ where: { id: followerId }, select: { createdAt: true } });
  take("follow", followerId, { createdAt: follower?.createdAt });
  const existing = await db.follow.findFirst({ where: { followerId, ...target }, select: { id: true } });
  if (existing) {
    if (want === true) return true;
    await db.follow.delete({ where: { id: existing.id } });
    return false;
  }
  if (want === false) return false;
  const exists = "userId" in target ? await db.user.count({ where: { id: target.userId } }) : "locationId" in target ? await db.location.count({ where: { id: target.locationId } }) : Number(tagOfAddress(target.tag) === target.tag);
  if (!exists) return false;
  await db.follow.create({ data: { followerId, ...target, ...(at ? { createdAt: at } : {}) } });
  if ("userId" in target) {
    const told = await db.notification.findFirst({ where: { userId: target.userId, kind: "FOLLOW", actorId: followerId }, select: { id: true } });
    if (!told) await notify({ userId: target.userId, kind: "FOLLOW", actorId: followerId });
  }
  return true;
}
