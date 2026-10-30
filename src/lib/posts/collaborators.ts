// Collaborative posts (the owner's spec, 29 October 2026: "Collaborative posts that appear on multiple creators'
// profiles"; "Tags, mentions and collaborative posts"). A post's author asks someone, by username, to be its co-author;
// once they accept, the post says it is by both ("with @them") and is on both profiles. Up to COLLABORATORS_MAX to a
// post. Either can end it: its author takes a co-author off (or takes an invitation back), a co-author leaves. The post
// stays its author's: only they edit, hide or delete it. Never on an anonymous post: co-authors would say whose it is.
import { db } from "@/lib/db";
import { notify } from "@/lib/notifications";

export const COLLABORATORS_MAX = 3;

export class CollabError extends Error {}

/** Asks someone to be a co-author of a post of one's own: they are told, and it waits for them. */
export async function inviteCollaborator(authorId: string, postId: string, username: string): Promise<void> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, parentId: true, removedAt: true, anonymous: true, _count: { select: { collaborators: true } } } });
  if (!post || post.removedAt || post.parentId) throw new CollabError("Only a post that is still up can have co-authors.");
  if (post.authorId !== authorId) throw new CollabError("Only the person who posted it can ask someone to be its co-author.");
  if (post.anonymous) throw new CollabError("A post made as Anonymous source cannot have co-authors: they would say whose it is.");
  const name = username.trim().replace(/^@/, "").toLowerCase();
  if (!name) throw new CollabError("Write their username.");
  const person = await db.user.findFirst({ where: { username: name }, select: { id: true } });
  if (!person) throw new CollabError(`There is nobody on Prosophic called @${name}.`);
  if (person.id === authorId) throw new CollabError("You are its author already.");
  if (await db.block.count({ where: { OR: [{ blockerId: authorId, blockedId: person.id }, { blockerId: person.id, blockedId: authorId }] } })) throw new CollabError(`@${name} cannot be asked.`);
  if (await db.postCollaborator.count({ where: { postId, userId: person.id } })) return;
  if (post._count.collaborators >= COLLABORATORS_MAX) throw new CollabError(`A post can have ${COLLABORATORS_MAX} co-authors at most.`);
  await db.postCollaborator.create({ data: { postId, userId: person.id } });
  await notify({ userId: person.id, kind: "COLLAB_INVITE", actorId: authorId, postId });
}

/** Accepts being a co-author (its author is told), or declines (the invitation goes; they are not told). */
export async function answerInvitation(userId: string, postId: string, accept: boolean): Promise<void> {
  const asked = await db.postCollaborator.findUnique({ where: { postId_userId: { postId, userId } }, select: { acceptedAt: true, post: { select: { authorId: true, removedAt: true } } } });
  if (!asked || asked.post.removedAt) throw new CollabError("That invitation is no longer there.");
  if (!accept) {
    await db.postCollaborator.delete({ where: { postId_userId: { postId, userId } } });
    return;
  }
  if (asked.acceptedAt) return;
  await db.postCollaborator.update({ where: { postId_userId: { postId, userId } }, data: { acceptedAt: new Date() } });
  await notify({ userId: asked.post.authorId, kind: "COLLAB_ACCEPTED", actorId: userId, postId });
}

/** A co-author leaves, or the post's author takes one off (or takes an invitation back). */
export async function removeCollaborator(byId: string, postId: string, userId: string): Promise<void> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true } });
  if (!post) throw new CollabError("That post is no longer there.");
  if (byId !== userId && byId !== post.authorId) throw new CollabError("Only its author, or the co-author, can do that.");
  await db.postCollaborator.deleteMany({ where: { postId, userId } });
}

/** A post's co-authors and the people asked, in the order they were asked. */
export function collaboratorsOf(postId: string) {
  return db.postCollaborator.findMany({ where: { postId }, orderBy: { invitedAt: "asc" }, select: { userId: true, acceptedAt: true, user: { select: { username: true, displayName: true } } } });
}

/** The co-authors a post shows (those who accepted), as a select. */
export const coAuthorsSelect = { where: { acceptedAt: { not: null } }, orderBy: { invitedAt: "asc" as const }, select: { user: { select: { username: true, displayName: true } } } } as const;
