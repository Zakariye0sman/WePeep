// Thanks and helpful votes (the owner's spec, 29 October 2026: "'Thank the reporter' button that sends appreciation
// without needing a comment"; "'Helpful' votes on comments, so thoughtful replies rise to the top instead of the loudest
// ones"; "Thank-you notifications"; "Context-aware reactions: on tragic events, replace the heart"). Neither moves a post
// anywhere. A reporter is told once of each person's thanks; a writer of a comment, once of each person's vote. Helpful
// comments come first under a post. An anonymous reporter is thanked like any other: the thanks reach them, and nobody
// learns who they are.
import { db } from "@/lib/db";
import { take } from "@/lib/moderation/limits";
import { notify } from "@/lib/notifications";

export class AppreciationError extends Error {}

/** A vote on a post or a comment, or taken back: whether it is on now, told once to the person it is for. */
async function toggle(userId: string, postId: string, kind: "THANK" | "HELPFUL_COMMENT", told: "THANKED" | "COMMENT_HELPFUL", authorId: string): Promise<boolean> {
  const existing = await db.vote.findFirst({ where: { userId, kind, postId }, select: { id: true } });
  if (existing) {
    await db.vote.delete({ where: { id: existing.id } });
    return false;
  }
  take("like", userId);
  await db.vote.create({ data: { userId, kind, postId } });
  const said = await db.notification.findFirst({ where: { userId: authorId, kind: told, actorId: userId, postId }, select: { id: true } });
  if (!said) await notify({ userId: authorId, kind: told, actorId: userId, postId });
  return true;
}

/** Thanks the reporter for a post, or takes the thanks back. Never one's own. */
export async function toggleThanks(userId: string, postId: string): Promise<boolean> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, parentId: true, removedAt: true } });
  if (!post || post.removedAt || post.parentId) throw new AppreciationError("That post is no longer up.");
  if (post.authorId === userId) throw new AppreciationError("This is your own post.");
  return toggle(userId, postId, "THANK", "THANKED", post.authorId);
}

/** Marks a comment helpful, or takes that back. Never one's own. */
export async function toggleHelpfulComment(userId: string, commentId: string): Promise<boolean> {
  const comment = await db.post.findUnique({ where: { id: commentId }, select: { authorId: true, parentId: true, removedAt: true } });
  if (!comment || comment.removedAt || !comment.parentId) throw new AppreciationError("That comment is no longer there.");
  if (comment.authorId === userId) throw new AppreciationError("This is your own comment.");
  return toggle(userId, commentId, "HELPFUL_COMMENT", "COMMENT_HELPFUL", comment.authorId);
}
