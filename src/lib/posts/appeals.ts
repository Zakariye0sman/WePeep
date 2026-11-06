// Appeals' rules (lib/posts/appeal-words.ts says what they are): who may post one, and closing one.
//   - A lost or found pet: anyone, on a post of their own (not a reply).
//   - A missing person: an official account only (User.officialAs), never anonymously, so that whoever asks is known.
//   - Its author closes it when the pet is home, or the person found: the post says so from then on. A missing
//     person's appeal is also taken out of sight then (hidden, as its author could hide any post: lib/posts/hidden.ts),
//     since a found person's picture should not go on travelling.
import type { PostAppeal } from "@/generated/prisma/client";
import { db } from "@/lib/db";

export class AppealError extends Error {}

/** Why this author may not make this appeal, or null. */
export function whyNotAppeal(appeal: PostAppeal | undefined, author: { officialAs: string | null } | null, post: { parentId?: string; anonymous?: boolean }): string | null {
  if (!appeal) return null;
  if (post.parentId) return "An appeal is a post of its own, not a reply.";
  if (appeal === "MISSING_PERSON") {
    if (!author?.officialAs) return "Only an official account, such as the police or a council, can post a missing-person appeal. A lost or found pet can be posted by anyone.";
    if (post.anonymous) return "A missing-person appeal says who is asking: it cannot be anonymous.";
  }
  return null;
}

/** Its author closes an appeal: the pet is home, or the person found. */
export async function closeAppeal(userId: string, postId: string, now = new Date()): Promise<void> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, appeal: true, appealClosedAt: true, removedAt: true } });
  if (!post || post.authorId !== userId || !post.appeal) throw new AppealError("That is not an appeal of yours.");
  if (post.appealClosedAt) return;
  const hide = post.appeal === "MISSING_PERSON" && !post.removedAt;
  await db.post.update({ where: { id: postId }, data: { appealClosedAt: now, ...(hide ? { removedAt: now, removedById: userId, removalReason: "HIDDEN" } : {}) } });
}
