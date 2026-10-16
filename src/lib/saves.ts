// Saving a post to find again (the owner, 15 October 2026: "Save or bookmark posts and clips"). Only the person who
// saved it sees what they saved (Saved, on their You screen); saving tells nobody and moves nothing. A post taken down
// stays out of the list, and goes from it for good when the post is deleted.
import { db } from "@/lib/db";
import { take } from "@/lib/limits";
import { cardSelect, PAGE_SIZE, type PostCard } from "@/lib/posts/queries";

/** Saves a post, or takes it out of what was saved. Returns whether it is saved now. */
export async function toggleSave(userId: string, postId: string): Promise<boolean> {
  take("save", userId);
  const post = await db.post.findUnique({ where: { id: postId }, select: { removedAt: true } });
  if (!post || post.removedAt) return false;
  const key = { userId_postId: { userId, postId } };
  if (await db.save.findUnique({ where: key, select: { postId: true } })) {
    await db.save.delete({ where: key });
    return false;
  }
  await db.save.create({ data: { userId, postId } });
  return true;
}

/** Which of these posts the person has saved (none for someone not signed in). */
export async function savedAmong(userId: string | null | undefined, postIds: string[]): Promise<Set<string>> {
  if (!userId || postIds.length === 0) return new Set();
  const saves = await db.save.findMany({ where: { userId, postId: { in: postIds } }, select: { postId: true } });
  return new Set(saves.map((save) => save.postId));
}

/** What the person saved, the latest saved first, a page at a time. */
export async function savedPosts(userId: string, page = 0): Promise<{ posts: PostCard[]; hasMore: boolean }> {
  const saves = await db.save.findMany({
    where: { userId, post: { removedAt: null } },
    orderBy: { createdAt: "desc" },
    skip: Math.max(0, page) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
    select: { post: { select: cardSelect } },
  });
  return { posts: saves.slice(0, PAGE_SIZE).map((save) => save.post), hasMore: saves.length > PAGE_SIZE };
}
