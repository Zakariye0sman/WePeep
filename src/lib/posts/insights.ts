// Insights (17 October 2026, from the owner's list of what other platforms have): what the author of a post is told of
// how it was received. Numbers only, never who: how many times it was opened (a clip: watched; lib/clips/index.ts,
// countView), how many times its card was seen in a feed, and the likes, replies, reposts and quotes anyone can count.
// Its author's own looking is never counted. How many saved it is not told: saving tells nobody (lib/posts/saves.ts).
import { db } from "@/lib/db";
import { take } from "@/lib/moderation/limits";

/** How many cards one report of what was seen may name. */
export const SEEN_AT_ONCE = 50;

/**
 * Cards seen in a feed (a second on the screen, components/feed/seen-in-feed.tsx): one more on each one's count, its
 * author's own excepted. `who`: the person, or the connection of someone not signed in, held to the brake.
 */
export async function countSeen(postIds: string[], viewerId: string | null, who: string): Promise<number> {
  const ids = [...new Set(postIds.filter((id) => typeof id === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(id)))].slice(0, SEEN_AT_ONCE);
  if (!ids.length) return 0;
  take("seen", who);
  const counted = await db.post.updateMany({ where: { id: { in: ids }, removedAt: null, ...(viewerId ? { authorId: { not: viewerId } } : {}) }, data: { seen: { increment: 1 } } });
  return counted.count;
}

export type Insights = { clip: boolean; opened: number; seen: number; likes: number; replies: number; reposts: number; quotes: number; since: Date };

/** A post's numbers, for its author only (null for anyone else, a reply, or a post taken down). */
export async function insightsFor(postId: string, viewerId: string): Promise<Insights | null> {
  const post = await db.post.findUnique({
    where: { id: postId },
    select: { authorId: true, parentId: true, removedAt: true, clip: true, views: true, seen: true, threadParts: true, createdAt: true, _count: { select: { votes: { where: { kind: "LIKE" } }, thread: { where: { removedAt: null } }, quotes: { where: { removedAt: null } } } } },
  });
  if (!post || post.authorId !== viewerId || post.parentId || post.removedAt) return null;
  const reposts = await db.vote.count({ where: { postId, kind: "REPOST" } });
  return { clip: post.clip, opened: post.views, seen: post.seen, likes: post._count.votes, replies: post._count.thread - post.threadParts, reposts, quotes: post._count.quotes, since: post.createdAt };
}
