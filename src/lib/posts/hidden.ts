// Posts out of public view by their author's own choice, not a moderator's (the owner's spec, 29 October 2026: "Hide or
// archive posts without deleting them"; the panic button's "hide recent posts"; and comments waiting for approval).
//
// They are kept as a post taken down is (removedAt set), so that every feed, page, count and search that leaves out a
// post taken down leaves these out too, with the reason saying whose choice it was:
// - HIDDEN: its author hid it (one of their own posts, not a reply). They still see it, and can show it again.
// - PENDING: a comment waiting for the post's author to approve it (lib/safety/comments.ts). Its writer and the post's
//   author see it; nobody else does, not even as an empty place in the thread.
// - BY_REPORTER: a comment the post's author took down (lib/safety/comments.ts); it says so where it was.
// - PAUSED: its author paused their account (lib/accounts/pause.ts); it comes back when they do.
// None is a moderator's decision: none is on the public record of take-downs (/flags), nor counted as one on a
// profile, nor put back by a moderator.
import { db } from "@/lib/db";
import { PostError } from "@/lib/posts/create";

export const OWN_REASONS = ["HIDDEN", "PENDING", "BY_REPORTER", "PAUSED"] as const;
export type OwnReason = (typeof OWN_REASONS)[number];

/** Whether a post out of view is so by its author's own choice (hidden, or a comment waiting), not a moderator's. */
export const byOwnChoice = (reason: string | null | undefined): boolean => OWN_REASONS.includes(reason as OwnReason);

/** Hides one of one's own posts (not a reply) from everyone else. */
export async function hidePost(userId: string, postId: string): Promise<void> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, parentId: true, removedAt: true } });
  if (!post || post.authorId !== userId) throw new PostError("Only the person who posted it can hide it.");
  if (post.parentId) throw new PostError("A reply cannot be hidden; it can be deleted.");
  if (post.removedAt) throw new PostError("That post is not up.");
  await db.post.update({ where: { id: postId }, data: { removedAt: new Date(), removedById: userId, removalReason: "HIDDEN", removalNote: null } });
}

/** Shows a post one hid again. */
export async function showPost(userId: string, postId: string): Promise<void> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, removalReason: true } });
  if (!post || post.authorId !== userId || post.removalReason !== "HIDDEN") throw new PostError("That post is not one you hid.");
  await db.post.update({ where: { id: postId }, data: { removedAt: null, removedById: null, removalReason: null } });
}

/** Hides all of someone's posts (not replies) from this moment back to `since`. Returns how many. */
export async function hideRecent(userId: string, since: Date): Promise<number> {
  const done = await db.post.updateMany({
    where: { authorId: userId, parentId: null, removedAt: null, createdAt: { gte: since } },
    data: { removedAt: new Date(), removedById: userId, removalReason: "HIDDEN" },
  });
  return done.count;
}

/** One's hidden posts, the latest hidden first. */
export function hiddenPosts(userId: string, take = 50) {
  return db.post.findMany({
    where: { authorId: userId, removalReason: "HIDDEN" },
    orderBy: { removedAt: "desc" },
    take,
    select: { id: true, headline: true, body: true, createdAt: true, removedAt: true },
  });
}
