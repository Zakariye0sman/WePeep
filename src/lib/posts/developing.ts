// A report still developing (the owner's spec, 29 October 2026: "'Developing' pulse animation on stories still
// changing"): posted in the last DEVELOPING_HOURS, and changed in the last DEVELOPING_CHANGE_HOURS, by its reporter
// adding to its thread, editing it, or its label changing. What other people say under it does not make it developing:
// that is talk about the news, not news. Nothing here reads a database.

export const DEVELOPING_HOURS = 6;
export const DEVELOPING_CHANGE_HOURS = 2;

export type DevelopingInput = {
  createdAt: Date;
  editedAt?: Date | null;
  statusAt?: Date | null;
  /** The reporter's own latest addition to its thread, if any. */
  latestPartAt?: Date | null;
};

export function isDeveloping(post: DevelopingInput, now: Date): boolean {
  const hour = 3_600_000;
  if (now.getTime() - post.createdAt.getTime() > DEVELOPING_HOURS * hour) return false;
  return [post.latestPartAt, post.editedAt, post.statusAt].some((at) => at && now.getTime() - at.getTime() <= DEVELOPING_CHANGE_HOURS * hour);
}

/**
 * The reporter's own latest addition to the thread, among a post's latest thread items (`thread`: newest first, each
 * with its author and the author of what it answers). An addition answers the post or an earlier addition, so its
 * reporter wrote both; the reporter answering someone else's comment is talk, not an addition.
 */
export function latestPart(authorId: string, thread: readonly { createdAt: Date; authorId: string; parent?: { authorId: string } | null }[]): Date | null {
  return thread.find((item) => item.authorId === authorId && item.parent?.authorId === authorId)?.createdAt ?? null;
}
