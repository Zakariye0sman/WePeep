// The comments on a post, for the panel beside a clip (lib/posts/comments-rules.ts says what a comment is). They are the
// post's replies, every level of them, read from the same rows as the discussion on the post's own page. Anyone may
// read them: they are public posts.
import { COMMENTS_SHOWN, type CommentList } from "@/lib/posts/comments-rules";
import { db } from "@/lib/db";
import { hasMutedWord, quietFor } from "@/lib/moderation/mutes";
import { REMOVAL_LABEL, type RemovalReason } from "@/lib/moderation/removal-reasons";

/** Everything said under a post, oldest first. Null when there is no such post to comment on. */
export async function commentsOn(postId: string, viewerId: string | null): Promise<CommentList | null> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { parentId: true, removedAt: true } });
  if (!post || post.removedAt || post.parentId) return null;
  const [rows, total] = await Promise.all([
    db.post.findMany({
      where: { rootId: postId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: COMMENTS_SHOWN + 1,
      select: {
        id: true,
        parentId: true,
        body: true,
        createdAt: true,
        editedAt: true,
        challengesClaimId: true,
        removedAt: true,
        removalReason: true,
        authorId: true,
        author: { select: { username: true, displayName: true, avatarId: true } },
        _count: { select: { votes: { where: { kind: "LIKE" } } } },
      },
    }),
    db.post.count({ where: { rootId: postId, removedAt: null } }),
  ]);
  const shown = rows.slice(0, COMMENTS_SHOWN);
  // A comment that is gone is kept only as the place where others answered: one nobody answered is not shown at all.
  // (Newest first here: what answers a comment was always written after it.)
  const answered = new Set<string>();
  for (const row of [...shown].reverse()) {
    if (row.parentId && (!row.removedAt || answered.has(row.id))) answered.add(row.parentId);
  }
  const kept = shown.filter((row) => !row.removedAt || answered.has(row.id));
  const quiet = await quietFor(viewerId);
  const liked = viewerId && kept.length
    ? new Set((await db.vote.findMany({ where: { userId: viewerId, kind: "LIKE", postId: { in: kept.map((row) => row.id) } }, select: { postId: true } })).map((vote) => vote.postId))
    : new Set<string | null>();
  return {
    comments: kept.map((row) => ({
      id: row.id,
      parentId: row.parentId ?? postId,
      body: row.removedAt ? "" : row.body,
      createdAt: row.createdAt.toISOString(),
      edited: !row.removedAt && row.editedAt !== null,
      challenges: !row.removedAt && row.challengesClaimId !== null,
      author: row.author,
      likes: row.removedAt ? 0 : row._count.votes,
      liked: !row.removedAt && liked.has(row.id),
      gone: !row.removedAt ? null : row.removalReason ? `Removed by a moderator. Reason: ${REMOVAL_LABEL[row.removalReason as RemovalReason]}.` : "Deleted by its author.",
      muted: !row.removedAt && (quiet.people.includes(row.authorId) || hasMutedWord(row.body, quiet.words)),
    })),
    total,
    more: rows.length > COMMENTS_SHOWN,
  };
}
