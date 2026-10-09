// Who may reply to a post. It is the choice of the person whose post started the thread (Settings, "Privacy":
// anyone, only people they follow, or nobody), and nobody replies under the post of someone who has blocked them.
//
// One kind of reply is never shut out by that choice: a CHALLENGE to a claim, which comes with counter-evidence. A
// person may decide who chats under their posts; they may not decide that their claims go unanswered. (Someone who
// has been blocked still cannot reply at all: a block is about a person, not about a post.)
import { db } from "@/lib/db";

type Asked = { replierId: string; parentAuthorId: string; rootAuthorId: string; challenge: boolean };

/** Null if this person may reply here; otherwise why not, in words for them. */
export async function whyNotReply({ replierId, parentAuthorId, rootAuthorId, challenge }: Asked): Promise<string | null> {
  const authors = [...new Set([parentAuthorId, rootAuthorId])].filter((id) => id !== replierId);
  if (authors.length === 0) return null;
  if ((await db.block.count({ where: { blockerId: { in: authors }, blockedId: replierId } })) > 0) return "You cannot reply here.";
  if (challenge || rootAuthorId === replierId) return null;
  const author = await db.user.findUnique({ where: { id: rootAuthorId }, select: { repliesFrom: true, username: true } });
  if (!author || author.repliesFrom === "EVERYONE") return null;
  const who = author.username ? `@${author.username}` : "The person who posted this";
  const still = "A claim in it can still be challenged, with evidence.";
  if (author.repliesFrom === "NOBODY") return `${who} has turned replies off. ${still}`;
  const followed = await db.follow.findFirst({ where: { followerId: rootAuthorId, userId: replierId }, select: { id: true } });
  return followed ? null : `${who} only takes replies from people they follow. ${still}`;
}

/** The same question for a post someone is looking at (to say so before they write): may this person reply to it? */
export async function whyNotReplyTo(replierId: string, postId: string): Promise<string | null> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, root: { select: { authorId: true } } } });
  if (!post) return null;
  return whyNotReply({ replierId, parentAuthorId: post.authorId, rootAuthorId: post.root?.authorId ?? post.authorId, challenge: false });
}
