// Communities (the owner's spec, 29 October 2026: "Groups or communities for local areas or topics, like a
// neighborhood news group"). Anyone signed in may start one: a name, a line about it, and a place if it is local. Its
// page is open to read (`/c/<slug>`): what its members posted in it, newest first. Members post in it from the editor
// ("Post in"), each post public as every post is, and on the community's page too; what is posted in the communities
// someone joined is in their Following feed. Whoever started it looks after it (ADMIN): they take a post out of it (the
// post stays up, outside it) or a member out, and can make another member an admin. Never across a block.
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { LimitError, take } from "@/lib/moderation/limits";
import { hideWhoAndWhere, placeShown } from "@/lib/posts/anonymous";
import { PAGE_SIZE, cardSelect, type PostCard } from "@/lib/posts/queries";
import { slugify } from "@/lib/site/text";

export const COMMUNITY_NAME_MAX = 60;
export const COMMUNITY_ABOUT_MAX = 300;
/** How many communities one person may start. */
export const STARTED_MAX = 10;

export class CommunityError extends Error {}

/** Starts a community; its starter is its first member and its admin. Returns its slug. */
export async function startCommunity(userId: string, input: { name: string; about?: string; place?: string | null }): Promise<string> {
  const name = input.name.replace(/\s+/g, " ").trim().slice(0, COMMUNITY_NAME_MAX);
  if (name.length < 3) throw new CommunityError("Give it a name of three letters or more.");
  try {
    take("settings", userId);
  } catch (error) {
    if (error instanceof LimitError) throw new CommunityError(error.message);
    throw error;
  }
  if ((await db.community.count({ where: { startedById: userId } })) >= STARTED_MAX) throw new CommunityError(`You have started ${STARTED_MAX} communities.`);
  const place = input.place?.trim() ? await db.location.findFirst({ where: { name: { equals: input.place.trim(), mode: "insensitive" } }, select: { id: true } }) : null;
  if (input.place?.trim() && !place) throw new CommunityError("That place is not known yet: choose one from the list, or leave it empty.");
  const base = slugify(name) || "community";
  let slug = base;
  for (let at = 2; await db.community.count({ where: { slug } }); at += 1) slug = `${base}-${at}`;
  await db.community.create({
    data: { slug, name, about: input.about?.replace(/\s+/g, " ").trim().slice(0, COMMUNITY_ABOUT_MAX) || null, locationId: place?.id ?? null, startedById: userId, members: { create: { userId, role: "ADMIN" } } },
  });
  return slug;
}

/** Joins a community, or leaves it (its last admin cannot leave while others are in it). */
export async function joinCommunity(userId: string, communityId: string, join: boolean): Promise<void> {
  const community = await db.community.findUnique({ where: { id: communityId }, select: { startedById: true } });
  if (!community) throw new CommunityError("That community is not there any more.");
  if (!join) {
    const me = await db.communityMember.findUnique({ where: { communityId_userId: { communityId, userId } }, select: { role: true } });
    if (me?.role === "ADMIN" && (await db.communityMember.count({ where: { communityId, role: "ADMIN" } })) === 1 && (await db.communityMember.count({ where: { communityId } })) > 1) {
      throw new CommunityError("Make another member an admin before you leave.");
    }
    await db.communityMember.deleteMany({ where: { communityId, userId } });
    return;
  }
  if (community.startedById && (await db.block.count({ where: { OR: [{ blockerId: userId, blockedId: community.startedById }, { blockerId: community.startedById, blockedId: userId }] } }))) throw new CommunityError("You cannot join this community.");
  try {
    take("follow", userId);
  } catch (error) {
    if (error instanceof LimitError) throw new CommunityError(error.message);
    throw error;
  }
  await db.communityMember.upsert({ where: { communityId_userId: { communityId, userId } }, create: { communityId, userId }, update: {} });
}

/** Whether someone may post in a community (they are in it). */
export async function mayPostIn(userId: string, communityId: string): Promise<boolean> {
  return (await db.communityMember.count({ where: { communityId, userId } })) > 0;
}

async function adminOf(userId: string, communityId: string): Promise<void> {
  const me = await db.communityMember.findUnique({ where: { communityId_userId: { communityId, userId } }, select: { role: true } });
  if (me?.role !== "ADMIN") throw new CommunityError("Only its admins can do that.");
}

/** An admin takes a post out of the community: it stays up, outside it. */
export async function takeOutOfCommunity(userId: string, postId: string): Promise<void> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { communityId: true, authorId: true } });
  if (!post?.communityId) return;
  if (post.authorId !== userId) await adminOf(userId, post.communityId);
  await db.post.update({ where: { id: postId }, data: { communityId: null } });
}

/** An admin takes a member out (and their posts stay where they are), or makes them an admin. */
export async function manageMember(adminId: string, communityId: string, userId: string, to: "out" | "admin"): Promise<void> {
  await adminOf(adminId, communityId);
  if (adminId === userId) throw new CommunityError("Not yourself.");
  if (to === "out") await db.communityMember.deleteMany({ where: { communityId, userId } });
  else await db.communityMember.updateMany({ where: { communityId, userId }, data: { role: "ADMIN" } });
}

/** A community's page: about it, how many are in it, the viewer's place in it, and a page of its posts. */
export async function communityPage(slug: string, viewerId: string | null, page = 0, now = new Date()) {
  const community = await db.community.findUnique({ where: { slug }, select: { id: true, slug: true, name: true, about: true, createdAt: true, location: { select: { slug: true, name: true } }, _count: { select: { members: true } } } });
  if (!community) return null;
  const [me, rows] = await Promise.all([
    viewerId ? db.communityMember.findUnique({ where: { communityId_userId: { communityId: community.id, userId: viewerId } }, select: { role: true } }) : null,
    // (a post whose place is still held back is not listed yet: a local community would say where it was made)
    db.post.findMany({ where: { AND: [{ communityId: community.id, parentId: null, removedAt: null }, placeShown(now)] }, orderBy: { createdAt: "desc" }, skip: Math.max(0, page) * PAGE_SIZE, take: PAGE_SIZE + 1, select: cardSelect }),
  ]);
  const posts: PostCard[] = hideWhoAndWhere(rows, viewerId, now);
  return { community: { ...community, members: community._count.members }, member: Boolean(me), admin: me?.role === "ADMIN", posts: posts.slice(0, PAGE_SIZE), more: posts.length > PAGE_SIZE };
}

/** The members of a community, for its admins to look after: admins first. */
export function membersOf(communityId: string) {
  return db.communityMember.findMany({ where: { communityId }, orderBy: [{ role: "desc" }, { joinedAt: "asc" }], take: 200, select: { role: true, user: { select: { id: true, username: true, displayName: true } } } });
}

/** The communities someone is in (to post in, and for their Following feed). */
export function communitiesOf(userId: string) {
  return db.communityMember.findMany({ where: { userId }, orderBy: { joinedAt: "asc" }, select: { role: true, community: { select: { id: true, slug: true, name: true } } } });
}

/** Communities to find: those of the viewer's place first, then the most joined. */
export async function communitiesToFind(placeId: string | null, take = 30) {
  const near: Prisma.CommunityWhereInput = placeId ? { locationId: placeId } : { id: "" };
  const [local, popular] = await Promise.all([
    placeId ? db.community.findMany({ where: near, orderBy: { members: { _count: "desc" } }, take: 10, select: { id: true, slug: true, name: true, about: true, location: { select: { name: true } }, _count: { select: { members: true } } } }) : [],
    db.community.findMany({ orderBy: { members: { _count: "desc" } }, take, select: { id: true, slug: true, name: true, about: true, location: { select: { name: true } }, _count: { select: { members: true } } } }),
  ]);
  const seen = new Set(local.map((one) => one.id));
  return [...local, ...popular.filter((one) => !seen.has(one.id))].slice(0, take).map((one) => ({ id: one.id, slug: one.slug, name: one.name, about: one.about, place: one.location?.name ?? null, members: one._count.members }));
}
