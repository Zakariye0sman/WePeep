// Comments, as the panel beside a clip shows them: what one is, and how they are arranged. (In a file of its own,
// with nothing from the server in it, so that the panel in the browser and the server agree.)
//
// A comment is a reply (prisma: a Post with a parent): the panel is another way of reading and writing the same
// discussion that is on the post's own page. They are in the order they were written. Likes are shown and counted,
// and move nothing.

/** How long a comment written in the panel may be. */
export const COMMENT_MAX = 1000;
/** How many the panel shows. A longer discussion is read on the post's own page, which has all of it. */
export const COMMENTS_SHOWN = 300;

export type Comment = {
  id: string;
  /** What it answers: the post itself, or another comment. */
  parentId: string;
  body: string;
  createdAt: string;
  edited: boolean;
  /** Whether it challenges one of the post's claims, with counter-evidence (which is read on the post's page). */
  challenges: boolean;
  author: { username: string | null; displayName: string | null; avatarId: string | null };
  likes: number;
  /** Whether the person looking has liked it (always false for a visitor). */
  liked: boolean;
  /** Gone, and what is said in its place. It is kept only where others answered it, so their answers make sense. */
  gone: string | null;
  /** By someone the reader muted, or with a word they muted: folded away until they ask to see it (lib/moderation/mutes.ts). */
  muted: boolean;
  /** Waiting for the reporter's approval (lib/safety/comments.ts): only its writer and the reporter see it meanwhile. */
  waiting?: boolean;
  /** How many found it helpful, and whether the reader did (lib/posts/appreciation.ts). */
  helpful?: number;
  markedHelpful?: boolean;
  /** The language it is in, as told (lib/posts/translation.ts): a reader in another is offered a translation. */
  language?: string | null;
};

/**
 * What is known about the post, above its comments (the owner's spec, 29 October 2026: "Context / fact-check section
 * pinned above regular comments"): its label, what it means, and the verifier's decision standing on it, if any.
 */
export type CommentContext = {
  status: "VERIFIED" | "UNVERIFIED" | "DISPUTED" | "FALSE";
  stance: "FIRSTHAND" | "ANALYSIS" | "OPINION" | null;
  meaning: string;
  claims: number;
  decision: { note: string; by: string; as: string; sources: number } | null;
  /** It shows injury, violence or death: the box says "Please comment with care". */
  sensitive?: boolean;
};

/**
 * `pinnedId`: the comment its reporter pinned above the others, if it is still there. `mine`: the person looking wrote
 * the post (they may pin a comment written on it).
 */
export type CommentList = { comments: Comment[]; total: number; more: boolean; pinnedId: string | null; mine: boolean; context: CommentContext };

/** A comment written on the post, and under it everything said in answer, to it or to one another. */
export type CommentThread = { comment: Comment; answers: { comment: Comment; to: string | null }[] };

export function nameOf(author: { username: string | null; displayName: string | null }): string {
  return author.displayName || (author.username ? `@${author.username}` : "Someone");
}

/**
 * Comments as they are read: each one written on the post, in the order they were written, and under each the
 * answers, oldest first, however far down the conversation went (an answer to an answer says whom it answers).
 */
export function threadsOf(comments: Comment[], postId: string): CommentThread[] {
  const byId = new Map(comments.map((comment) => [comment.id, comment]));
  const parentOf = (comment: Comment) => (comment.parentId === postId ? undefined : byId.get(comment.parentId));
  /** The comment on the post that a conversation hangs from. (One whose parent is not shown stands by itself.) */
  const headOf = (comment: Comment): Comment => {
    let at = comment;
    for (let steps = 0; steps < 100; steps += 1) {
      const parent = parentOf(at);
      if (!parent) break;
      at = parent;
    }
    return at;
  };
  const threads = new Map<string, CommentThread>();
  for (const comment of comments) if (!parentOf(comment)) threads.set(comment.id, { comment, answers: [] });
  for (const comment of comments) {
    const parent = parentOf(comment);
    if (!parent) continue;
    const head = headOf(comment);
    threads.get(head.id)?.answers.push({ comment, to: parent.id === head.id ? null : nameOf(parent.author) });
  }
  // (the helpful ones first, otherwise in the order they were written: lib/posts/appreciation.ts)
  return [...threads.values()].sort((a, b) => (b.comment.helpful ?? 0) - (a.comment.helpful ?? 0));
}
