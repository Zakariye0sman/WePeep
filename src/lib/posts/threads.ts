// Threads (17 October 2026, from the list of what other platforms have that Prosophic did not: "continue working").
// A thread is a post and what its author added to it: their reply to it, their replies to those, and so on, in the
// order written; the way a reporter adds updates to a story as it unfolds. Anyone else's reply, and the author's
// answers to it, are the discussion. Nothing new is needed to make one: "Add to thread" is a reply to the thread's
// latest part, and so has a reply's rules (lib/posts/replies.ts: a person can always reply under their own post).
// How many parts are still up is kept on the post (`threadParts`), so a card says "Thread of 4" in one query.
import { db } from "@/lib/db";

type Piece = { id: string; parentId: string | null; authorId: string; createdAt: Date; removedAt: Date | null };
const piece = { id: true, parentId: true, authorId: true, createdAt: true, removedAt: true } as const;

/**
 * The parts of the thread that starts at `root`, found among `replies` (any replies under it), oldest first: each a
 * reply by the root's author to the root or to another part. A part deleted or taken down is still among them, since
 * the parts after it hang from it; the page says what happened to it.
 */
export function partsOf<T extends Piece>(root: { id: string; authorId: string }, replies: T[]): T[] {
  const under = new Map<string, T[]>();
  for (const reply of replies) if (reply.parentId) under.set(reply.parentId, [...(under.get(reply.parentId) ?? []), reply]);
  const parts: T[] = [];
  const next = [root.id];
  while (next.length) {
    for (const reply of under.get(next.shift()!) ?? []) {
      if (reply.authorId !== root.authorId) continue;
      parts.push(reply);
      next.push(reply.id);
    }
  }
  return parts.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

/**
 * Counts again the parts of the thread that starts at `rootId` that are still up, and keeps the number on it. `by`:
 * only when that person wrote the post (after a reply: only its author's own replies can change the count).
 */
export async function recountThread(rootId: string, { by }: { by?: string } = {}): Promise<number> {
  const root = await db.post.findUnique({ where: { id: rootId }, select: { id: true, authorId: true, parentId: true, threadParts: true } });
  if (!root || root.parentId || (by && root.authorId !== by)) return root?.threadParts ?? 0;
  const own = await db.post.findMany({ where: { rootId, authorId: root.authorId }, select: piece });
  const count = partsOf(root, own).filter((part) => !part.removedAt).length;
  if (count !== root.threadParts) await db.post.update({ where: { id: rootId }, data: { threadParts: count } });
  return count;
}

/** After a reply was deleted, taken down or put back: its thread's count kept right. */
export async function recountThreadOf(postId: string): Promise<void> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { rootId: true } });
  if (post?.rootId) await recountThread(post.rootId);
}

/** Where a part of a thread is read: in its thread, at its place. Null for a post that is not a part of one. */
export async function placeInThread(post: { id: string; authorId: string; rootId: string | null }): Promise<string | null> {
  if (!post.rootId) return null;
  const root = await db.post.findUnique({ where: { id: post.rootId }, select: { id: true, authorId: true } });
  if (!root || root.authorId !== post.authorId) return null;
  const own = await db.post.findMany({ where: { rootId: root.id, authorId: root.authorId }, select: piece });
  return partsOf(root, own).some((part) => part.id === post.id) ? `/post/${root.id}#post-${post.id}` : null;
}
