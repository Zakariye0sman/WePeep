// Telling people when a post they shared is corrected, disputed or rated false (the owner's spec, 29 October 2026:
// "anyone who viewed or shared a post is notified if it's later disputed or corrected. Neither TikTok nor Instagram
// does this").
//
// Who shared it is known already: they reposted it, sent it in a message, saved it, liked it, or said "I saw this too".
// They are told here, as a notification. Who only looked at it is never kept on the server: their phone keeps the posts
// it watched and asks for the list below, the same for everyone, and compares the two itself (lib/posts/changes.ts).
import { db } from "@/lib/db";
import { notify } from "@/lib/notifications";
import { WATCHED_DAYS, type Change } from "@/lib/posts/changes";
import { excerpt } from "@/lib/site/format";

/** The most people one change tells, at once (a post shared by more is told to the most recent). */
export const TOLD_AT_MOST = 2000;
/** The most changes the list gives at once (the latest). */
export const CHANGES_AT_MOST = 500;

/** Everyone who shared a post, but its author: the most recent first. */
export async function whoShared(postId: string): Promise<string[]> {
  const [post, votes, saves, sent] = await Promise.all([
    db.post.findUnique({ where: { id: postId }, select: { authorId: true } }),
    db.vote.findMany({ where: { postId, kind: { in: ["REPOST", "LIKE", "CORROBORATE"] } }, orderBy: { createdAt: "desc" }, take: TOLD_AT_MOST, select: { userId: true } }),
    db.save.findMany({ where: { postId }, orderBy: { createdAt: "desc" }, take: TOLD_AT_MOST, select: { userId: true } }),
    db.message.findMany({ where: { sharedPostId: postId }, orderBy: { createdAt: "desc" }, take: TOLD_AT_MOST, select: { senderId: true } }),
  ]);
  if (!post) return [];
  const people = new Set<string>();
  for (const id of [...votes.map((vote) => vote.userId), ...sent.map((message) => message.senderId), ...saves.map((save) => save.userId)]) {
    if (id !== post.authorId) people.add(id);
    if (people.size >= TOLD_AT_MOST) break;
  }
  return [...people];
}

/**
 * Tells everyone who shared a post that it was `what` ("disputed", "rated false", or "corrected: what was corrected").
 * Returns how many were told (those who switched these off, or blocked the author, are not).
 */
export async function tellWhoShared(postId: string, what: string): Promise<number> {
  let told = 0;
  for (const userId of await whoShared(postId)) {
    if (await notify({ userId, kind: "CORRECTION", postId, detail: what })) told += 1;
  }
  return told;
}

/**
 * Every post corrected, or now disputed or rated false, since `since` (at most WATCHED_DAYS ago), the latest first: for a
 * phone to compare with the posts it watched. All of it is public on the posts themselves. With `viewerId`, each says
 * whether that person was told of it already, or wrote it (so their phone does not tell them again).
 */
export async function recentChanges(since: Date, viewerId: string | null = null, now = new Date()): Promise<Change[]> {
  const from = new Date(Math.max(since.getTime(), now.getTime() - WATCHED_DAYS * 86_400_000));
  const [corrections, worse] = await Promise.all([
    db.postRevision.findMany({
      where: { correction: true, replacedAt: { gte: from }, post: { removedAt: null } },
      orderBy: { replacedAt: "desc" },
      take: CHANGES_AT_MOST,
      select: { postId: true, note: true, replacedAt: true, post: { select: { headline: true, body: true, authorId: true } } },
    }),
    db.post.findMany({
      where: { status: { in: ["DISPUTED", "FALSE"] }, statusAt: { gte: from }, removedAt: null },
      orderBy: { statusAt: "desc" },
      take: CHANGES_AT_MOST,
      select: { id: true, status: true, statusAt: true, headline: true, body: true, authorId: true },
    }),
  ]);
  const changes = [
    ...corrections.map((row) => ({ postId: row.postId, kind: "corrected" as const, note: row.note, title: row.post.headline || excerpt(row.post.body, 90), at: row.replacedAt, authorId: row.post.authorId })),
    ...worse.map((row) => ({ postId: row.id, kind: row.status === "FALSE" ? ("false" as const) : ("disputed" as const), note: null, title: row.headline || excerpt(row.body, 90), at: row.statusAt ?? from, authorId: row.authorId })),
  ]
    .sort((one, other) => other.at.getTime() - one.at.getTime())
    .slice(0, CHANGES_AT_MOST);
  const told = viewerId && changes.length
    ? new Set((await db.notification.findMany({ where: { userId: viewerId, kind: "CORRECTION", postId: { in: changes.map((change) => change.postId) }, createdAt: { gte: from } }, select: { postId: true } })).map((note) => note.postId))
    : new Set<string | null>();
  return changes.map(({ authorId, at, ...change }) => ({ ...change, at: at.toISOString(), toldYou: viewerId ? authorId === viewerId || told.has(change.postId) : false }));
}
