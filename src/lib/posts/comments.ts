// The comments on a post, for the panel beside a clip (lib/posts/comments-rules.ts says what a comment is). They are the
// post's replies, every level of them, read from the same rows as the discussion on the post's own page. Anyone may
// read them: they are public posts.
import { COMMENTS_SHOWN, type CommentList } from "@/lib/posts/comments-rules";
import { hideWhoAndWhere } from "@/lib/posts/anonymous";
import { db } from "@/lib/db";
import { hasMutedWord, quietFor } from "@/lib/moderation/mutes";
import { REMOVAL_LABEL, type RemovalReason } from "@/lib/moderation/removal-reasons";
import { labelWords, STANCE_MEANING, STATUS_MEANING } from "@/lib/posts/labels";
import { verifierPhrase } from "@/lib/posts/verification";

export class CommentError extends Error {}

/**
 * Its author pins a comment written on their post above the others, or unpins it (`commentId` null). One at a time: a
 * new one takes the old one's place.
 */
export async function pinComment(userId: string, postId: string, commentId: string | null): Promise<void> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, removedAt: true, parentId: true } });
  if (!post || post.removedAt || post.parentId) throw new CommentError("That post is no longer there.");
  if (post.authorId !== userId) throw new CommentError("Only the person who posted it can pin a comment.");
  if (commentId) {
    const comment = await db.post.findUnique({ where: { id: commentId }, select: { parentId: true, removedAt: true } });
    if (!comment || comment.removedAt || comment.parentId !== postId) throw new CommentError("Only a comment written on the post can be pinned.");
  }
  await db.post.update({ where: { id: postId }, data: { pinnedCommentId: commentId } });
}

/** Everything said under a post, oldest first. Null when there is no such post to comment on. */
export async function commentsOn(postId: string, viewerId: string | null): Promise<CommentList | null> {
  const post = await db.post.findUnique({
    where: { id: postId },
    select: {
      parentId: true,
      removedAt: true,
      authorId: true,
      status: true,
      stance: true,
      sensitive: true,
      pinnedCommentId: true,
      _count: { select: { claims: true } },
      verifications: { where: { withdrawnAt: null }, orderBy: { createdAt: "desc" }, take: 1, select: { note: true, kind: true, sources: true, verifier: { select: { username: true, displayName: true } } } },
    },
  });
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
        anonymous: true,
        language: true,
        author: { select: { username: true, displayName: true, avatarId: true } },
        _count: { select: { votes: { where: { kind: "LIKE" } } } },
      },
    }),
    db.post.count({ where: { rootId: postId, removedAt: null } }),
  ]);
  // (a comment waiting for the reporter's approval is there only for its writer and the reporter: lib/safety/comments.ts;
  // an anonymous reporter's own comments in their thread show nobody in particular: lib/posts/anonymous.ts)
  const visible = hideWhoAndWhere(
    rows.filter((row) => row.removalReason !== "PENDING" || (viewerId !== null && (row.authorId === viewerId || post.authorId === viewerId))),
    viewerId,
  );
  const shown = visible.slice(0, COMMENTS_SHOWN);
  // A comment that is gone is kept only as the place where others answered: one nobody answered is not shown at all.
  // (Newest first here: what answers a comment was always written after it.)
  const answered = new Set<string>();
  for (const row of [...shown].reverse()) {
    if (row.parentId && (!row.removedAt || row.removalReason === "PENDING" || answered.has(row.id))) answered.add(row.parentId);
  }
  const waiting = (row: (typeof shown)[number]) => row.removalReason === "PENDING";
  const kept = shown.filter((row) => !row.removedAt || waiting(row) || answered.has(row.id));
  const quiet = await quietFor(viewerId);
  // (how many found each helpful, and whether the reader did: lib/posts/appreciation.ts)
  const helpful = kept.length ? await db.vote.findMany({ where: { kind: "HELPFUL_COMMENT", postId: { in: kept.map((row) => row.id) } }, select: { postId: true, userId: true } }) : [];
  const liked = viewerId && kept.length
    ? new Set((await db.vote.findMany({ where: { userId: viewerId, kind: "LIKE", postId: { in: kept.map((row) => row.id) } }, select: { postId: true } })).map((vote) => vote.postId))
    : new Set<string | null>();
  return {
    comments: kept.map((row) => ({
      id: row.id,
      parentId: row.parentId ?? postId,
      body: row.removedAt && !waiting(row) ? "" : row.body,
      createdAt: row.createdAt.toISOString(),
      edited: !row.removedAt && row.editedAt !== null,
      challenges: !row.removedAt && row.challengesClaimId !== null,
      author: row.author,
      language: row.language,
      helpful: helpful.filter((vote) => vote.postId === row.id).length,
      markedHelpful: helpful.some((vote) => vote.postId === row.id && vote.userId === viewerId),
      likes: row.removedAt ? 0 : row._count.votes,
      liked: !row.removedAt && liked.has(row.id),
      gone: !row.removedAt || waiting(row) ? null : row.removalReason === "BY_REPORTER" ? "Removed by the reporter whose post this is." : row.removalReason ? `Removed by a moderator. Reason: ${REMOVAL_LABEL[row.removalReason as RemovalReason]}.` : "Deleted by its author.",
      muted: !row.removedAt && (quiet.people.includes(row.authorId) || hasMutedWord(row.body, quiet.words)),
      ...(waiting(row) ? { waiting: true } : {}),
    })),
    total,
    more: rows.length > COMMENTS_SHOWN,
    pinnedId: post.pinnedCommentId && kept.some((row) => row.id === post.pinnedCommentId && !row.removedAt) ? post.pinnedCommentId : null,
    mine: viewerId === post.authorId,
    context: {
      status: post.status,
      stance: post.stance,
      sensitive: post.sensitive,
      meaning: labelWords(post.status, post.stance) === "Opinion" ? STANCE_MEANING.OPINION : STATUS_MEANING[post.status],
      claims: post._count.claims,
      decision: post.verifications[0]
        ? {
            note: post.verifications[0].note,
            by: post.verifications[0].verifier.displayName || (post.verifications[0].verifier.username ? `@${post.verifications[0].verifier.username}` : "A verifier"),
            as: verifierPhrase(post.verifications[0].kind),
            sources: post.verifications[0].sources.length,
          }
        : null,
    },
  };
}
