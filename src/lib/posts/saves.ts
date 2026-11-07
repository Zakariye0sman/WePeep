// Saving a post to find again (the owner, 15 October 2026: "Save or bookmark posts and clips"). Only the person who
// saved it sees what they saved (Saved, on their You screen); saving tells nobody and moves nothing. A post taken down
// stays out of the list, and goes from it for good when the post is deleted. Saved posts can be kept in folders, named
// by their owner: a folder is made by putting something in it, and is there while something is.
import { db } from "@/lib/db";
import { take } from "@/lib/moderation/limits";
import { hideWhoAndWhere } from "@/lib/posts/anonymous";
import { cardSelect, PAGE_SIZE, type PostCard } from "@/lib/posts/queries";

/** Folders one person may keep saved posts in, and how long a folder's name may be. */
export const FOLDERS_MAX = 20;
export const FOLDER_NAME_MAX = 40;

/** A sentence the person can act on. */
export class SaveError extends Error {}

/** A folder's name as typed, tidied: one line, kept to its length. Empty: no folder. */
export const folderName = (raw: string): string => raw.replace(/\s+/g, " ").trim().slice(0, FOLDER_NAME_MAX);

/** The person's folders (A to Z), with how many saved posts each holds. */
export async function foldersOf(userId: string): Promise<{ name: string; count: number }[]> {
  const rows = await db.save.groupBy({ by: ["folder"], where: { userId, folder: { not: null }, post: { removedAt: null } }, _count: { _all: true } });
  return rows.filter((row) => row.folder).map((row) => ({ name: row.folder!, count: row._count._all })).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Puts a saved post in a folder (one of the person's, or a new one made by being used), or out of any (null). A name
 * in other letters (capitals or not) is the same folder. Gives back the folder it is in now.
 */
export async function setSaveFolder(userId: string, postId: string, raw: string | null): Promise<string | null> {
  take("save", userId);
  const key = { userId_postId: { userId, postId } };
  if (!(await db.save.findUnique({ where: key, select: { postId: true } }))) throw new SaveError("That post is not among your saved posts.");
  const wanted = raw === null ? "" : folderName(raw);
  if (!wanted) {
    await db.save.update({ where: key, data: { folder: null } });
    return null;
  }
  // Every name in use, a folder holding only posts since taken down included, so it is not made a second time.
  const named = await db.save.findMany({ where: { userId, folder: { not: null } }, distinct: ["folder"], select: { folder: true } });
  const same = named.map((row) => row.folder ?? "").find((name) => name.toLowerCase() === wanted.toLowerCase());
  if (!same && (await foldersOf(userId)).length >= FOLDERS_MAX) throw new SaveError(`You have ${FOLDERS_MAX} folders. Put it in one of them, or take one away first.`);
  const folder = same ?? wanted;
  await db.save.update({ where: key, data: { folder } });
  return folder;
}

/** Takes a folder away: what was in it stays saved, in no folder. Gives back how many posts were in it. */
export async function removeFolder(userId: string, name: string): Promise<number> {
  return (await db.save.updateMany({ where: { userId, folder: name }, data: { folder: null } })).count;
}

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

/** What the person saved (in one folder, if one is named), the latest saved first, a page at a time, and the folder each is in. */
/**
 * The posts someone liked, the latest liked first (the owner, 7 November 2026, as Instagram's "Your activity" and TikTok's
 * Liked tab): theirs alone to see, on Saved (app/saved/page.tsx, ?view=liked). Not those taken down since.
 */
export async function likedPosts(userId: string, page = 0): Promise<{ posts: PostCard[]; hasMore: boolean }> {
  const likes = await db.vote.findMany({
    where: { kind: "LIKE", userId, post: { removedAt: null } },
    orderBy: { createdAt: "desc" },
    skip: Math.max(0, page) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
    select: { post: { select: cardSelect } },
  });
  const posts = likes.flatMap((like) => (like.post ? [like.post] : []));
  return { posts: hideWhoAndWhere(posts.slice(0, PAGE_SIZE), userId), hasMore: posts.length > PAGE_SIZE };
}

export async function savedPosts(userId: string, page = 0, folder?: string | null): Promise<{ posts: PostCard[]; folderOf: Record<string, string | null>; hasMore: boolean }> {
  const saves = await db.save.findMany({
    where: { userId, post: { removedAt: null }, ...(folder ? { folder } : {}) },
    orderBy: { createdAt: "desc" },
    skip: Math.max(0, page) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
    select: { folder: true, post: { select: cardSelect } },
  });
  const shown = saves.slice(0, PAGE_SIZE);
  // (saving an anonymous post says no more of it than reading it did: lib/posts/anonymous.ts)
  return { posts: hideWhoAndWhere(shown.map((save) => save.post), userId), folderOf: Object.fromEntries(shown.map((save) => [save.post.id, save.folder])), hasMore: saves.length > PAGE_SIZE };
}
