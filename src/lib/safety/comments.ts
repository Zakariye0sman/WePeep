// What the author of a post decides about the comments on it (the owner's spec, 29 October 2026: "Comment approval,
// delete, filters and hidden words for the post owner"; "Restrict, block and mute"; "Limits: temporarily restrict
// comments and messages during harassment waves").
//
// A comment waits for the author's approval (lib/posts/hidden.ts, PENDING: seen by its writer and the author only) when:
// - the author approves every comment first (Settings, Safety);
// - its writer is someone the author restricted;
// - the author has Limits on, and its writer does not follow them;
// - it has one of the words the author hides.
// Never a challenge with evidence: a claim can always be challenged, whoever may comment. The author can also take down
// a comment on their post (but not a challenge), which then says so.
import { db } from "@/lib/db";
import { hasMutedWord } from "@/lib/moderation/mutes";
import { notify, notifyMentions } from "@/lib/notifications";
import { CommentError } from "@/lib/posts/comments";

export type Held = "approval" | "restricted" | "limits" | "words";

export const HELD_WORDS: Record<Held, string> = {
  approval: "You approve every comment first",
  restricted: "From someone you restricted",
  limits: "Limits are on, and they do not follow you",
  words: "It has a word you hide",
};

/** The words someone hides in comments on their posts, from how they are kept (commas between). */
export const hiddenWordsOf = (stored: string | null | undefined): string[] =>
  (stored ?? "").split(",").map((word) => word.trim().toLowerCase()).filter((word) => word.length > 0).slice(0, 100);

/** Whether a comment by `writerId` on `rootAuthorId`'s post waits for their approval, and why; null: it goes up at once. */
export async function holdFor(rootAuthorId: string, writerId: string, text: string, { challenge = false, anonymous = false, now = new Date() } = {}): Promise<Held | null> {
  if (writerId === rootAuthorId || challenge) return null;
  const author = await db.user.findUnique({ where: { id: rootAuthorId }, select: { approveComments: true, limitsUntil: true, hiddenCommentWords: true } });
  if (!author) return null;
  if (author.approveComments) return "approval";
  // (on an anonymous post, nothing that turns on who the writer is to its author: being held would say who wrote it)
  if (!anonymous && (await db.restrict.count({ where: { restricterId: rootAuthorId, restrictedId: writerId } }))) return "restricted";
  if (!anonymous && author.limitsUntil && author.limitsUntil > now && !(await db.follow.count({ where: { followerId: writerId, userId: rootAuthorId } }))) return "limits";
  if (hasMutedWord(text, hiddenWordsOf(author.hiddenCommentWords))) return "words";
  return null;
}

/** A comment on a post of theirs that waits, for its author to look at. */
async function waitingOn(userId: string, commentId: string) {
  const comment = await db.post.findUnique({ where: { id: commentId }, select: { id: true, authorId: true, body: true, removalReason: true, parentId: true, parent: { select: { authorId: true } }, root: { select: { authorId: true } } } });
  if (!comment || comment.removalReason !== "PENDING" || comment.root?.authorId !== userId) throw new CommentError("That comment is not waiting for you.");
  return comment;
}

/** Approves a waiting comment: it goes up, and whoever it answers (and anyone it mentions) is told now. */
export async function approveComment(userId: string, commentId: string): Promise<void> {
  const comment = await waitingOn(userId, commentId);
  await db.post.update({ where: { id: commentId }, data: { removedAt: null, removedById: null, removalReason: null } });
  if (comment.parent && comment.parent.authorId !== comment.authorId) await notify({ userId: comment.parent.authorId, kind: "REPLY", actorId: comment.authorId, postId: commentId, detail: comment.body });
  await notifyMentions(comment.authorId, commentId, comment.body, [comment.parent?.authorId]);
}

/** Declines a waiting comment: it is deleted. Its writer is not told. */
export async function declineComment(userId: string, commentId: string): Promise<void> {
  await waitingOn(userId, commentId);
  await db.post.delete({ where: { id: commentId } });
}

/** The author of a post takes down a comment on it (not a challenge with evidence): it says the reporter removed it. */
export async function removeComment(userId: string, commentId: string): Promise<void> {
  const comment = await db.post.findUnique({ where: { id: commentId }, select: { authorId: true, removedAt: true, challengesClaimId: true, root: { select: { authorId: true } } } });
  if (!comment || comment.removedAt) throw new CommentError("That comment is no longer there.");
  if (comment.root?.authorId !== userId || comment.authorId === userId) throw new CommentError("Only the person whose post it is can remove someone's comment on it.");
  if (comment.challengesClaimId) throw new CommentError("A challenge with evidence cannot be removed by the person whose claim it challenges. Report it if it breaks a rule.");
  await db.post.update({ where: { id: commentId }, data: { removedAt: new Date(), removedById: userId, removalReason: "BY_REPORTER", body: "", headline: null } });
}

/** The comments waiting on one of their posts (or all of them), the oldest first. */
export function waitingComments(userId: string, rootId?: string) {
  return db.post.findMany({
    where: { removalReason: "PENDING", root: { authorId: userId }, ...(rootId ? { rootId } : {}) },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: { id: true, body: true, createdAt: true, rootId: true, author: { select: { username: true, displayName: true } } },
  });
}

/** Restricts someone, or stops: whether they are restricted now. They are not told. */
export async function toggleRestrict(userId: string, otherId: string): Promise<boolean> {
  if (userId === otherId) throw new CommentError("You cannot restrict yourself.");
  const done = await db.restrict.deleteMany({ where: { restricterId: userId, restrictedId: otherId } });
  if (done.count) return false;
  await db.restrict.create({ data: { restricterId: userId, restrictedId: otherId } });
  return true;
}

/** Limits for a number of days (comments from people who do not follow them wait; they cannot be messaged by them), or off. */
export async function setLimits(userId: string, days: number | null, now = new Date()): Promise<Date | null> {
  const until = days && days > 0 ? new Date(now.getTime() + Math.min(days, 28) * 86_400_000) : null;
  await db.user.update({ where: { id: userId }, data: { limitsUntil: until } });
  return until;
}

/** Whether `fromId` may start a conversation with `toId`, as far as restrict and Limits go (lib/messages decides the rest). */
export async function mayStartConversation(fromId: string, toId: string, now = new Date()): Promise<boolean> {
  if (await db.restrict.count({ where: { restricterId: toId, restrictedId: fromId } })) return false;
  const person = await db.user.findUnique({ where: { id: toId }, select: { limitsUntil: true } });
  if (person?.limitsUntil && person.limitsUntil > now && !(await db.follow.count({ where: { followerId: fromId, userId: toId } }))) return false;
  return true;
}
