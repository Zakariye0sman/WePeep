// Broadcast channels (the owner's spec, 29 October 2026: "Broadcast channels: one-to-many updates from a reporter or
// outlet to subscribers"). One to an account (`/u/<username>/channel`), open to read. Its owner posts updates: a few
// words, and a post to point to if they want. Anyone signed in may join it, or leave; members are told of each update
// (CHANNEL_POST, which they can switch off in Settings, or mute this channel alone) and react with one of a few emoji,
// counted by emoji and never shown as whose. Nobody but its owner writes in it; a block either way keeps someone out.
import { db } from "@/lib/db";
import { LimitError, take } from "@/lib/moderation/limits";
import { notify } from "@/lib/notifications";

export const CHANNEL_NAME_MAX = 60;
export const CHANNEL_ABOUT_MAX = 300;
export const UPDATE_MAX = 2000;
export const REACTIONS = ["👍", "❤️", "😮", "🙏", "😢"] as const;
/** How many updates a channel's page shows, the newest last. */
export const UPDATES_SHOWN = 50;

export class ChannelError extends Error {}

const blockedEitherWay = async (one: string, other: string) => (await db.block.count({ where: { OR: [{ blockerId: one, blockedId: other }, { blockerId: other, blockedId: one }] } })) > 0;

/** Opens one's channel, or renames it. */
export async function openChannel(ownerId: string, name: string, about: string): Promise<string> {
  const called = name.replace(/\s+/g, " ").trim().slice(0, CHANNEL_NAME_MAX);
  if (!called) throw new ChannelError("Give your channel a name.");
  const said = about.replace(/\s+/g, " ").trim().slice(0, CHANNEL_ABOUT_MAX) || null;
  const channel = await db.channel.upsert({ where: { ownerId }, create: { ownerId, name: called, about: said }, update: { name: called, about: said }, select: { id: true } });
  return channel.id;
}

/** Closes one's channel: its updates and members go. */
export async function closeChannel(ownerId: string): Promise<void> {
  await db.channel.deleteMany({ where: { ownerId } });
}

/** Joins a channel, or leaves it. */
export async function joinChannel(userId: string, channelId: string, join: boolean): Promise<void> {
  const channel = await db.channel.findUnique({ where: { id: channelId }, select: { ownerId: true } });
  if (!channel) throw new ChannelError("That channel is not there any more.");
  if (!join) {
    await db.channelMember.deleteMany({ where: { channelId, userId } });
    return;
  }
  if (channel.ownerId === userId) throw new ChannelError("It is your own channel.");
  if (await blockedEitherWay(userId, channel.ownerId)) throw new ChannelError("You cannot join this channel.");
  try {
    take("follow", userId);
  } catch (error) {
    if (error instanceof LimitError) throw new ChannelError(error.message);
    throw error;
  }
  await db.channelMember.upsert({ where: { channelId_userId: { channelId, userId } }, create: { channelId, userId }, update: {} });
}

/** Mutes a channel one joined (not told of its updates), or unmutes it. */
export async function muteChannel(userId: string, channelId: string, muted: boolean): Promise<void> {
  await db.channelMember.updateMany({ where: { channelId, userId }, data: { muted } });
}

/** Its owner posts an update: its members who have not muted it are told. */
export async function postToChannel(ownerId: string, body: string, postId?: string | null): Promise<string> {
  const channel = await db.channel.findUnique({ where: { ownerId }, select: { id: true } });
  if (!channel) throw new ChannelError("Open your channel first.");
  const words = body.trim().slice(0, UPDATE_MAX);
  if (!words) throw new ChannelError("Write the update.");
  try {
    take("postBurst", ownerId);
  } catch (error) {
    if (error instanceof LimitError) throw new ChannelError(error.message);
    throw error;
  }
  const pointed = postId ? await db.post.findFirst({ where: { id: postId, removedAt: null, parentId: null }, select: { id: true } }) : null;
  if (postId && !pointed) throw new ChannelError("That post is not there any more.");
  const update = await db.channelMessage.create({ data: { channelId: channel.id, body: words, postId: pointed?.id ?? null }, select: { id: true } });
  const members = await db.channelMember.findMany({ where: { channelId: channel.id, muted: false }, select: { userId: true } });
  const detail = words.replace(/\s+/g, " ").slice(0, 140);
  for (const { userId } of members) await notify({ userId, kind: "CHANNEL_POST", actorId: ownerId, detail });
  return update.id;
}

/** Its owner takes an update down. */
export async function deleteUpdate(ownerId: string, updateId: string): Promise<void> {
  await db.channelMessage.deleteMany({ where: { id: updateId, channel: { ownerId } } });
}

/** A member reacts to an update with one of REACTIONS, or takes the reaction back (null). */
export async function reactToUpdate(userId: string, updateId: string, emoji: string | null): Promise<void> {
  const update = await db.channelMessage.findUnique({ where: { id: updateId }, select: { channelId: true, channel: { select: { ownerId: true } } } });
  if (!update) throw new ChannelError("That update is not there any more.");
  const member = update.channel.ownerId === userId || (await db.channelMember.count({ where: { channelId: update.channelId, userId } })) > 0;
  if (!member) throw new ChannelError("Join the channel to react.");
  if (emoji === null) {
    await db.channelReaction.deleteMany({ where: { messageId: updateId, userId } });
    return;
  }
  if (!(REACTIONS as readonly string[]).includes(emoji)) throw new ChannelError("Choose one of the reactions.");
  try {
    take("react", userId);
  } catch (error) {
    if (error instanceof LimitError) throw new ChannelError(error.message);
    throw error;
  }
  await db.channelReaction.upsert({ where: { messageId_userId: { messageId: updateId, userId } }, create: { messageId: updateId, userId, emoji }, update: { emoji } });
}

/** A channel's page, by its owner's username, as `viewerId` sees it (null: someone signed out). Null: no such channel. */
export async function channelPage(username: string, viewerId: string | null) {
  const owner = await db.user.findUnique({ where: { username: username.toLowerCase() }, select: { id: true, username: true, displayName: true, avatarId: true, channel: { select: { id: true, name: true, about: true, createdAt: true, _count: { select: { members: true } } } } } });
  if (!owner?.username || !owner.channel) return null;
  if (viewerId && viewerId !== owner.id && (await blockedEitherWay(viewerId, owner.id))) return null;
  const channel = owner.channel;
  const [membership, rows] = await Promise.all([
    viewerId ? db.channelMember.findUnique({ where: { channelId_userId: { channelId: channel.id, userId: viewerId } }, select: { muted: true } }) : null,
    db.channelMessage.findMany({
      where: { channelId: channel.id },
      orderBy: { createdAt: "desc" },
      take: UPDATES_SHOWN,
      select: { id: true, body: true, postId: true, createdAt: true, reactions: { select: { emoji: true, userId: true } } },
    }),
  ]);
  const posts = await db.post.findMany({ where: { id: { in: rows.flatMap((row) => (row.postId ? [row.postId] : [])) }, removedAt: null }, select: { id: true, headline: true, body: true } });
  return {
    owner: { id: owner.id, username: owner.username, displayName: owner.displayName, avatarId: owner.avatarId },
    channel: { id: channel.id, name: channel.name, about: channel.about, members: channel._count.members },
    mine: viewerId === owner.id,
    joined: Boolean(membership),
    muted: membership?.muted ?? false,
    updates: rows.reverse().map((row) => {
      const post = posts.find((one) => one.id === row.postId) ?? null;
      return {
        id: row.id,
        body: row.body,
        createdAt: row.createdAt,
        post: post ? { id: post.id, title: post.headline || post.body.slice(0, 90) } : null,
        // (how many of each, never whose; the viewer's own, to change it)
        reactions: REACTIONS.map((emoji) => ({ emoji, count: row.reactions.filter((one) => one.emoji === emoji).length })).filter((one) => one.count > 0),
        mine: viewerId ? row.reactions.find((one) => one.userId === viewerId)?.emoji ?? null : null,
      };
    }),
  };
}

/** The channels someone joined, the latest update first (for the Inbox). */
export async function channelsJoined(userId: string) {
  const rows = await db.channelMember.findMany({
    where: { userId },
    select: { muted: true, channel: { select: { id: true, name: true, owner: { select: { username: true, avatarId: true, displayName: true } }, messages: { orderBy: { createdAt: "desc" }, take: 1, select: { body: true, createdAt: true } } } } },
  });
  return rows
    .map((row) => ({ id: row.channel.id, name: row.channel.name, owner: row.channel.owner, muted: row.muted, latest: row.channel.messages[0] ?? null }))
    .sort((a, b) => (b.latest?.createdAt.getTime() ?? 0) - (a.latest?.createdAt.getTime() ?? 0));
}
