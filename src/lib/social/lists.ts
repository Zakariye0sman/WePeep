// Lists, which are also starter packs (the owner's list, 5 November 2026: "Lists / custom feeds" and "Starter packs":
// one thing, not two). A list is people someone chose (List, ListMember): its page (/lists/<id>) is their posts, the
// newest first, a feed of one's own making. A public list can be shared, and anyone may follow everyone on it at once
// ("Follow all"): that is a starter pack, for someone new to a place or a subject. A private one is its owner's alone.
// Lists are kept with a person's followers and following (/u/<them>/follows?tab=lists), not on a page of their own.
//
// Being on someone's list is not being told anything, as with being followed by them, and a list shows nobody's
// anonymous posts: a list of its members beside a post would say whose it was (lib/posts/anonymous.ts).
import { db } from "@/lib/db";
import { hideWhoAndWhere } from "@/lib/posts/anonymous";
import { PAGE_SIZE, cardSelect, type PostCard } from "@/lib/posts/queries";
import { LimitError } from "@/lib/moderation/limits";
import { toggleFollow } from "@/lib/posts/votes";

/** How many lists one person may keep, and how many people one may hold. */
export const LISTS_MAX = 20;
export const LIST_MEMBERS_MAX = 150;
export const LIST_NAME_MAX = 60;
export const LIST_ABOUT_MAX = 300;

export class ListError extends Error {}

const person = { id: true, username: true, displayName: true, avatarId: true } as const;
/** (who can be on a list, and shown on it: an account with a username that is not paused, lib/accounts/pause.ts) */
const listable = { username: { not: null }, pausedAt: null } as const;

/** Someone's lists, as the follows page shows them: their public ones, and all of them to themselves. */
export async function listsOf(ownerId: string, viewerId: string | null) {
  const rows = await db.list.findMany({
    where: { ownerId, ...(viewerId === ownerId ? {} : { public: true }) },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, about: true, public: true, _count: { select: { members: { where: { user: listable } } } } },
  });
  return rows.map(({ _count, ...list }) => ({ ...list, members: _count.members }));
}

/** A list, if the viewer may see it (a public one, or their own), with its people. */
export async function listFor(id: string, viewerId: string | null) {
  const list = await db.list.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      about: true,
      public: true,
      ownerId: true,
      owner: { select: { username: true, displayName: true, pausedAt: true } },
      members: { where: { user: listable }, orderBy: { addedAt: "asc" }, select: { user: { select: person } } },
    },
  });
  if (!list || (!list.public && list.ownerId !== viewerId) || (list.owner.pausedAt && list.ownerId !== viewerId)) return null;
  return { ...list, members: list.members.map(({ user }) => ({ ...user, username: user.username! })) };
}

function checked(raw: { name: string; about?: string | null }) {
  const name = raw.name.replace(/\s+/g, " ").trim();
  const about = (raw.about ?? "").trim();
  if (!name) throw new ListError("Give the list a name.");
  if (name.length > LIST_NAME_MAX) throw new ListError(`Keep the name to ${LIST_NAME_MAX} characters.`);
  if (about.length > LIST_ABOUT_MAX) throw new ListError(`Keep what it is about to ${LIST_ABOUT_MAX} characters.`);
  return { name, about: about || null };
}

/** Makes a list. Its id. */
export async function createList(ownerId: string, raw: { name: string; about?: string | null; public?: boolean }): Promise<string> {
  const data = checked(raw);
  if ((await db.list.count({ where: { ownerId } })) >= LISTS_MAX) throw new ListError(`You can keep ${LISTS_MAX} lists. Delete one to make another.`);
  return (await db.list.create({ data: { ownerId, ...data, public: Boolean(raw.public) }, select: { id: true } })).id;
}

/** Changes a list's name, what it is about, and whether anyone may see it. */
export async function updateList(ownerId: string, id: string, raw: { name: string; about?: string | null; public?: boolean }): Promise<void> {
  const data = checked(raw);
  const done = await db.list.updateMany({ where: { id, ownerId }, data: { ...data, public: Boolean(raw.public) } });
  if (!done.count) throw new ListError("That list is not yours.");
}

export async function deleteList(ownerId: string, id: string): Promise<void> {
  await db.list.deleteMany({ where: { id, ownerId } });
}

/** Puts someone on one's list, by their username. */
export async function addToList(ownerId: string, id: string, username: string): Promise<void> {
  const list = await db.list.findFirst({ where: { id, ownerId }, select: { id: true, _count: { select: { members: true } } } });
  if (!list) throw new ListError("That list is not yours.");
  const who = await db.user.findFirst({ where: { ...listable, username: username.trim().replace(/^@/, "").toLowerCase() }, select: { id: true } });
  if (!who) throw new ListError("There is nobody with that username.");
  // (nobody who blocked the list's owner, or whom they blocked)
  if (await db.block.count({ where: { OR: [{ blockerId: who.id, blockedId: ownerId }, { blockerId: ownerId, blockedId: who.id }] } })) throw new ListError("You cannot put them on a list.");
  if (list._count.members >= LIST_MEMBERS_MAX) throw new ListError(`A list holds ${LIST_MEMBERS_MAX} people at most.`);
  await db.listMember.upsert({ where: { listId_userId: { listId: id, userId: who.id } }, create: { listId: id, userId: who.id }, update: {} });
}

export async function removeFromList(ownerId: string, id: string, userId: string): Promise<void> {
  await db.listMember.deleteMany({ where: { listId: id, userId, list: { ownerId } } });
}

/** The list's people's posts (not replies, nor anonymous ones), the newest first, a page at a time. */
export async function listPosts(id: string, viewerId: string | null, page = 0): Promise<{ posts: PostCard[]; more: boolean }> {
  const found = await db.post.findMany({
    where: { author: { onLists: { some: { listId: id } }, ...listable }, parentId: null, removedAt: null, anonymous: false, clip: false },
    orderBy: { createdAt: "desc" },
    skip: Math.max(0, page) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
    select: cardSelect,
  });
  return { posts: hideWhoAndWhere(found.slice(0, PAGE_SIZE), viewerId), more: found.length > PAGE_SIZE };
}

/**
 * Follows everyone on a list one may see, who is not oneself and not already followed (a starter pack). How many, and
 * whether some are left: follows have their hourly limit, here as everywhere (lib/moderation/limits.ts).
 */
export async function followAll(viewerId: string, id: string): Promise<{ added: number; left: boolean }> {
  const list = await listFor(id, viewerId);
  if (!list) throw new ListError("That list is not there.");
  const [followed, blocks] = await Promise.all([
    db.follow.findMany({ where: { followerId: viewerId, userId: { in: list.members.map((one) => one.id) } }, select: { userId: true } }),
    db.block.findMany({ where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] }, select: { blockerId: true, blockedId: true } }),
  ]);
  const away = new Set([...followed.map((one) => one.userId), ...blocks.map((one) => (one.blockerId === viewerId ? one.blockedId : one.blockerId))]);
  let added = 0;
  for (const member of list.members) {
    if (member.id === viewerId || away.has(member.id)) continue;
    // (each as a follow made by hand, with its limits and the follow told: lib/posts/votes.ts)
    try {
      if (await toggleFollow(viewerId, { userId: member.id })) added += 1;
    } catch (error) {
      if (error instanceof LimitError) return { added, left: true };
      throw error;
    }
  }
  return { added, left: false };
}
