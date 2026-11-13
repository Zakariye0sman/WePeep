// A person's own profile picture and cover, their link and pinned post, their own choices about what others see and
// may do (Settings), and the lists of who follows them and whom they follow.
//
// The picture is an upload of theirs like any other: decoded and written again without its hidden details before it
// is kept (lib/media/process.ts). It is public, as a profile is. Choosing another, or taking it off, deletes the old
// one from storage: nothing is kept that is not shown.
import { z } from "zod";

import { keptOn } from "@/lib/accounts/teens";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";

/** A sentence the person can act on. */
export class ProfileError extends Error {}

async function forget(media: { id: string; storageKey: string } | null | undefined): Promise<void> {
  if (!media) return;
  await db.mediaAsset.delete({ where: { id: media.id } }).catch(() => undefined);
  await getStorage().delete(media.storageKey).catch(() => undefined);
}

/** Makes one of the person's own uploaded pictures their profile picture. The one before it is deleted. */
export async function setAvatar(userId: string, mediaId: string): Promise<void> {
  const [media, user] = await Promise.all([
    db.mediaAsset.findUnique({
      where: { id: mediaId },
      select: { uploaderId: true, kind: true, status: true, postId: true, avatarOf: { select: { id: true } }, _count: { select: { messages: true, evidence: true, counterEvidence: true } } },
    }),
    db.user.findUnique({ where: { id: userId }, select: { avatar: { select: { id: true, storageKey: true } } } }),
  ]);
  const unused = media && !media.postId && !media.avatarOf && media._count.messages + media._count.evidence + media._count.counterEvidence === 0;
  if (!media || media.uploaderId !== userId || media.status !== "READY" || !unused) throw new ProfileError("That picture is not available. Choose it again.");
  if (media.kind !== "IMAGE") throw new ProfileError("A profile picture is a picture.");
  await db.user.update({ where: { id: userId }, data: { avatarId: mediaId } });
  await forget(user?.avatar);
}

/** Takes the profile picture off, and deletes it. */
export async function removeAvatar(userId: string): Promise<void> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { avatar: { select: { id: true, storageKey: true } } } });
  if (!user?.avatar) return;
  await db.user.update({ where: { id: userId }, data: { avatarId: null } });
  await forget(user.avatar);
}

/** Makes one of the person's own uploaded pictures the wide one across the top of their profile. */
export async function setCover(userId: string, mediaId: string): Promise<void> {
  const [media, user] = await Promise.all([
    db.mediaAsset.findUnique({
      where: { id: mediaId },
      select: { uploaderId: true, kind: true, status: true, postId: true, avatarOf: { select: { id: true } }, coverOf: { select: { id: true } }, _count: { select: { messages: true, evidence: true, counterEvidence: true } } },
    }),
    db.user.findUnique({ where: { id: userId }, select: { cover: { select: { id: true, storageKey: true } } } }),
  ]);
  const unused = media && !media.postId && !media.avatarOf && !media.coverOf && media._count.messages + media._count.evidence + media._count.counterEvidence === 0;
  if (!media || media.uploaderId !== userId || media.status !== "READY" || !unused) throw new ProfileError("That picture is not available. Choose it again.");
  if (media.kind !== "IMAGE") throw new ProfileError("A cover is a picture.");
  await db.user.update({ where: { id: userId }, data: { coverId: mediaId } });
  await forget(user?.cover);
}

/** Takes the cover off, and deletes it. */
export async function removeCover(userId: string): Promise<void> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { cover: { select: { id: true, storageKey: true } } } });
  if (!user?.cover) return;
  await db.user.update({ where: { id: userId }, data: { coverId: null } });
  await forget(user.cover);
}

/** How long a profile's link may be. */
export const WEBSITE_MAX = 200;

/** A link as it is kept: an https (or http) address, "https://" put in front when it was left off; null when empty. */
export function websiteFrom(raw: string): string | null {
  const typed = raw.trim();
  if (!typed) return null;
  let address: URL;
  try {
    address = new URL(/^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`);
  } catch {
    throw new ProfileError("That link is not a web address.");
  }
  if ((address.protocol !== "https:" && address.protocol !== "http:") || !address.hostname.includes(".")) throw new ProfileError("That link is not a web address.");
  const kept = address.toString();
  if (kept.length > WEBSITE_MAX) throw new ProfileError(`Keep the link to ${WEBSITE_MAX} characters.`);
  return kept;
}

/** How many links a profile can have, the website first (the owner, 6 November 2026: five, as Instagram). */
export const LINKS_MAX = 5;

/** The links after the website, as kept: each as websiteFrom keeps it, the same one once, LINKS_MAX - 1 at most. */
export function linksFrom(raws: readonly string[]): string[] {
  const kept: string[] = [];
  for (const raw of raws) {
    const link = websiteFrom(raw);
    if (link && !kept.includes(link)) kept.push(link);
  }
  return kept.slice(0, LINKS_MAX - 1);
}

/** How many posts can be pinned to the top of a profile at once (the owner, 6 November 2026: three, as Instagram). */
export const PIN_MAX = 3;

/**
 * Pins one of the person's own posts to the top of their profile, or unpins it (`pin` false). Pinning one more than
 * PIN_MAX unpins the one pinned longest ago. The pinned ones are shown newest pinned first (pinnedPosts).
 */
export async function pinPost(userId: string, postId: string, pin = true): Promise<void> {
  if (!pin) {
    await db.post.updateMany({ where: { id: postId, authorId: userId }, data: { pinnedAt: null } });
    return;
  }
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, parentId: true, removedAt: true, pinnedAt: true } });
  if (!post || post.authorId !== userId || post.parentId || post.removedAt) throw new ProfileError("Only a post of your own can be pinned to your profile.");
  if (post.pinnedAt) return;
  const pinned = await db.post.findMany({ where: { authorId: userId, pinnedAt: { not: null } }, orderBy: { pinnedAt: "asc" }, select: { id: true } });
  const over = pinned.slice(0, Math.max(0, pinned.length - (PIN_MAX - 1))).map((one) => one.id);
  await db.$transaction([
    ...(over.length ? [db.post.updateMany({ where: { id: { in: over } }, data: { pinnedAt: null } })] : []),
    db.post.update({ where: { id: postId }, data: { pinnedAt: new Date() } }),
  ]);
}

/** The posts a person pinned to the top of their profile that are still up, newest pinned first. */
export async function pinnedPosts(userId: string): Promise<string[]> {
  const pinned = await db.post.findMany({ where: { authorId: userId, pinnedAt: { not: null }, removedAt: null, parentId: null }, orderBy: { pinnedAt: "desc" }, take: PIN_MAX, select: { id: true } });
  return pinned.map((one) => one.id);
}

// ---------------------------------------------------------------- who follows them, and whom they follow

/**
 * Accounts like this one, as Instagram suggests them once someone follows it (the owner, 7 November 2026): those that its
 * followers follow most, which the reader does not follow yet; never someone hidden from searches for people, nor a
 * paused account.
 */
export async function similarAccounts(userId: string, viewerId: string, limit = 6) {
  const followed = (await db.follow.findMany({ where: { followerId: viewerId, userId: { not: null } }, select: { userId: true } })).flatMap((one) => (one.userId ? [one.userId] : []));
  const rows = await db.follow.groupBy({
    by: ["userId"],
    where: { userId: { notIn: [userId, viewerId, ...followed] }, follower: { following: { some: { userId } } }, user: { searchable: true, pausedAt: null, username: { not: null } } },
    _count: { _all: true },
    orderBy: { _count: { userId: "desc" } },
    take: limit,
  });
  const ids = rows.flatMap((row) => (row.userId ? [row.userId] : []));
  const people = await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true, displayName: true, avatarId: true } });
  return ids.flatMap((id) => people.filter((one) => one.id === id)).flatMap((one) => (one.username ? [{ ...one, username: one.username }] : []));
}

/**
 * The people someone follows who follow this person too, as Instagram says it under a profile ("Followed by Ana, Ben and
 * 3 others"): only those who keep their lists of whom they follow public (Settings, Privacy), the latest first.
 */
export async function followedByYourOwn(userId: string, viewerId: string): Promise<{ names: { username: string; name: string }[]; count: number }> {
  const where = { userId, follower: { showFollows: true, pausedAt: null, followers: { some: { followerId: viewerId } } } };
  const [rows, count] = await Promise.all([
    db.follow.findMany({ where, orderBy: { createdAt: "desc" }, take: 2, select: { follower: { select: { username: true, displayName: true } } } }),
    db.follow.count({ where }),
  ]);
  return { names: rows.flatMap(({ follower }) => (follower.username ? [{ username: follower.username, name: follower.displayName || `@${follower.username}` }] : [])), count };
}

export type Listed = { id: string; username: string; displayName: string | null; avatarId: string | null };
export const LIST_PAGE = 50;

/** How many follow the person, and how many people and places they follow. */
export async function followCounts(userId: string): Promise<{ followers: number; following: number }> {
  const [followers, following] = await Promise.all([
    db.follow.count({ where: { userId } }),
    db.follow.count({ where: { followerId: userId, OR: [{ userId: { not: null } }, { locationId: { not: null } }, { tag: { not: null } }] } }),
  ]);
  return { followers, following };
}

/** The people who follow someone, the latest first. */
export async function followersOf(userId: string, page = 0): Promise<{ people: Listed[]; more: boolean }> {
  const rows = await db.follow.findMany({
    where: { userId, follower: { username: { not: null } } },
    orderBy: { createdAt: "desc" },
    skip: Math.max(0, page) * LIST_PAGE,
    take: LIST_PAGE + 1,
    select: { follower: { select: { id: true, username: true, displayName: true, avatarId: true } } },
  });
  return { people: rows.slice(0, LIST_PAGE).map(({ follower }) => ({ ...follower, username: follower.username! })), more: rows.length > LIST_PAGE };
}

/** The people and places someone follows, the latest first. (The news topics they chose are not shown.) */
export async function followingOf(userId: string, page = 0): Promise<{ people: Listed[]; places: { slug: string; name: string }[]; tags: string[]; more: boolean }> {
  const rows = await db.follow.findMany({
    where: { followerId: userId, OR: [{ user: { username: { not: null } } }, { locationId: { not: null } }, { tag: { not: null } }] },
    orderBy: { createdAt: "desc" },
    skip: Math.max(0, page) * LIST_PAGE,
    take: LIST_PAGE + 1,
    select: { user: { select: { id: true, username: true, displayName: true, avatarId: true } }, location: { select: { slug: true, name: true } }, tag: true },
  });
  const shown = rows.slice(0, LIST_PAGE);
  return {
    people: shown.flatMap(({ user }) => (user?.username ? [{ ...user, username: user.username }] : [])),
    places: shown.flatMap(({ location }) => (location ? [location] : [])),
    // (the hashtags they follow: lib/posts/tags.ts)
    tags: shown.flatMap(({ tag }) => (tag ? [tag] : [])),
    more: rows.length > LIST_PAGE,
  };
}

// ---------------------------------------------------------------- privacy

export const AUDIENCES = ["EVERYONE", "FOLLOWING", "NOBODY"] as const;
export type Audience = (typeof AUDIENCES)[number];
export const AUDIENCE_LABEL: Record<Audience, string> = { EVERYONE: "Anyone", FOLLOWING: "Only people I follow", NOBODY: "Nobody" };

const privacyInput = z.object({
  showPlace: z.boolean(),
  livesHere: z.boolean().optional(),
  searchable: z.boolean(),
  repliesFrom: z.enum(AUDIENCES),
  mentionsFrom: z.enum(AUDIENCES),
  readReceipts: z.boolean(),
  showActive: z.boolean(),
  showFollows: z.boolean(),
  // (left as they are when not sent: the Settings screen always sends them)
  coverSensitive: z.boolean().optional(),
  allowCopies: z.boolean().optional(),
  footageFrom: z.enum(AUDIENCES).optional(),
});
export type Privacy = z.infer<typeof privacyInput>;

export const privacySelect = { showPlace: true, livesHere: true, searchable: true, repliesFrom: true, mentionsFrom: true, readReceipts: true, showActive: true, showFollows: true, coverSensitive: true, allowCopies: true, footageFrom: true } as const;

/** Saves a person's privacy choices: all of them at once, as the Settings screen sends them. */
export async function setPrivacy(userId: string, raw: unknown): Promise<void> {
  const parsed = privacyInput.safeParse(raw);
  if (!parsed.success) throw new ProfileError("Those choices could not be saved. Please try again.");
  await db.user.update({ where: { id: userId }, data: await keptOn(userId, parsed.data) });
}
