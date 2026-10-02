// Private messages between two people.
//
// - A conversation has exactly two members, and only they can read it. No page, feed, search or AI feature reads
//   messages: nothing in here is sent to the fact-check or to anyone else.
// - Who may START a conversation with someone is that person's choice (everyone, only people they follow, nobody).
//   Once they have written back, either can write.
// - Either person can block the other, which stops messages both ways.
// - A message can carry something shared: a news article (its address, headline and outlet) or a post on Prosophic.
// - A message can be deleted by whoever sent it. Deleting an account deletes the messages it sent.
import { z } from "zod";

import { db } from "@/lib/db";
import { MESSAGE_MAX } from "@/lib/message-limits";

export { MESSAGE_MAX };
/** Messages one person may send in an hour, and conversations they may start in a day: a brake on flooding. */
export const MESSAGES_PER_HOUR = 120;
export const NEW_CONVERSATIONS_PER_DAY = 30;
export const MESSAGES_FROM = ["EVERYONE", "FOLLOWING", "NOBODY"] as const;
export type MessagesFrom = (typeof MESSAGES_FROM)[number];
export const MESSAGES_FROM_LABEL: Record<MessagesFrom, string> = { EVERYONE: "Anyone on Prosophic", FOLLOWING: "Only people I follow", NOBODY: "Nobody" };

/** A sentence the person can act on. */
export class MessageError extends Error {}

const webAddress = z.string().trim().max(2000).refine((value) => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}, "That is not a web address.");

const shareInput = z.union([
  z.object({ kind: z.literal("article"), url: webAddress, title: z.string().trim().min(1).max(300), source: z.string().trim().max(120).optional() }),
  z.object({ kind: z.literal("post"), postId: z.string().min(1).max(64) }),
]);
export type Share = z.infer<typeof shareInput>;

const sendInput = z
  .object({
    toUserId: z.string().min(1).max(64).optional(),
    conversationId: z.string().min(1).max(64).optional(),
    body: z.string().trim().max(MESSAGE_MAX, `A message can be ${MESSAGE_MAX} characters at most.`).default(""),
    share: shareInput.optional(),
  })
  .refine((input) => Boolean(input.toUserId) !== Boolean(input.conversationId), "Say who the message is for.")
  .refine((input) => input.body.length > 0 || input.share, "Write something first.");

const pairKey = (a: string, b: string) => (a < b ? `${a}:${b}` : `${b}:${a}`);

async function blockedEitherWay(a: string, b: string): Promise<boolean> {
  return (await db.block.count({ where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] } })) > 0;
}

/**
 * May `fromId` write to `toId`? Null if so; otherwise why not, in words for the person asking. (The reason never says
 * that they were blocked: only that the person is not taking messages.)
 */
export async function whyNotMessage(fromId: string, toId: string): Promise<string | null> {
  if (fromId === toId) return "That is you.";
  const target = await db.user.findUnique({ where: { id: toId }, select: { username: true, messagesFrom: true } });
  if (!target?.username) return "That person is not on Prosophic.";
  const closed = "This person is not taking messages.";
  if (await blockedEitherWay(fromId, toId)) return closed;
  // someone who has written to you can always be answered
  const existing = await db.conversation.findUnique({ where: { pairKey: pairKey(fromId, toId) }, select: { messages: { where: { senderId: toId }, take: 1, select: { id: true } } } });
  if (existing?.messages.length) return null;
  if (target.messagesFrom === "NOBODY") return closed;
  if (target.messagesFrom === "FOLLOWING") {
    const follows = await db.follow.findFirst({ where: { followerId: toId, userId: fromId }, select: { id: true } });
    if (!follows) return "This person only takes messages from people they follow.";
  }
  return null;
}

/** Sends a message, starting the conversation if this is the first between the two. */
export async function sendMessage(senderId: string, raw: unknown): Promise<{ conversationId: string; messageId: string }> {
  const parsed = sendInput.safeParse(raw);
  if (!parsed.success) throw new MessageError(parsed.error.issues[0]?.message ?? "That message could not be sent.");
  const input = parsed.data;

  let toId = input.toUserId ?? null;
  let conversationId = input.conversationId ?? null;
  if (conversationId) {
    const members = await db.conversationMember.findMany({ where: { conversationId }, select: { userId: true } });
    if (!members.some((member) => member.userId === senderId)) throw new MessageError("That conversation is not yours.");
    toId = members.find((member) => member.userId !== senderId)?.userId ?? null;
    if (!toId) throw new MessageError("The other person has left Prosophic.");
  }
  const reason = await whyNotMessage(senderId, toId!);
  if (reason) throw new MessageError(reason);

  const hourAgo = new Date(Date.now() - 3_600_000);
  if ((await db.message.count({ where: { senderId, createdAt: { gt: hourAgo } } })) >= MESSAGES_PER_HOUR) {
    throw new MessageError("You have sent a lot of messages in the last hour. Please try again a little later.");
  }

  let shared: { sharedUrl?: string; sharedTitle?: string; sharedSource?: string | null; sharedPostId?: string } = {};
  if (input.share?.kind === "article") {
    shared = { sharedUrl: input.share.url, sharedTitle: input.share.title, sharedSource: input.share.source || null };
  } else if (input.share?.kind === "post") {
    const post = await db.post.findUnique({ where: { id: input.share.postId }, select: { removedAt: true } });
    if (!post || post.removedAt) throw new MessageError("That post is no longer there to share.");
    shared = { sharedPostId: input.share.postId };
  }

  if (!conversationId) {
    const key = pairKey(senderId, toId!);
    const existing = await db.conversation.findUnique({ where: { pairKey: key }, select: { id: true } });
    if (existing) {
      conversationId = existing.id;
    } else {
      const dayAgo = new Date(Date.now() - 86_400_000);
      const started = await db.conversation.count({ where: { createdAt: { gt: dayAgo }, messages: { some: { senderId } }, members: { some: { userId: senderId } } } });
      if (started >= NEW_CONVERSATIONS_PER_DAY) throw new MessageError("You have started a lot of conversations today. Please try again tomorrow.");
      const created = await db.conversation.create({ data: { pairKey: key, members: { create: [{ userId: senderId }, { userId: toId! }] } }, select: { id: true } });
      conversationId = created.id;
    }
  }

  const now = new Date();
  const [message] = await db.$transaction([
    db.message.create({ data: { conversationId, senderId, body: input.body, ...shared, createdAt: now }, select: { id: true } }),
    db.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: now } }),
    db.conversationMember.update({ where: { conversationId_userId: { conversationId, userId: senderId } }, data: { lastReadAt: now } }),
  ]);
  return { conversationId, messageId: message.id };
}

const messageSelect = {
  id: true,
  senderId: true,
  body: true,
  sharedUrl: true,
  sharedTitle: true,
  sharedSource: true,
  createdAt: true,
  sharedPost: { select: { id: true, headline: true, body: true, removedAt: true, author: { select: { username: true } } } },
} as const;

export type ShownMessage = {
  id: string;
  mine: boolean;
  body: string;
  at: string;
  article: { url: string; title: string; source: string | null } | null;
  post: { id: string; title: string; by: string | null } | null;
};

type MessageRow = {
  id: string;
  senderId: string;
  body: string;
  sharedUrl: string | null;
  sharedTitle: string | null;
  sharedSource: string | null;
  createdAt: Date;
  sharedPost: { id: string; headline: string | null; body: string; removedAt: Date | null; author: { username: string | null } } | null;
};

function shown(row: MessageRow, viewerId: string): ShownMessage {
  const post = row.sharedPost && !row.sharedPost.removedAt ? row.sharedPost : null;
  return {
    id: row.id,
    mine: row.senderId === viewerId,
    body: row.body,
    at: row.createdAt.toISOString(),
    article: row.sharedUrl ? { url: row.sharedUrl, title: row.sharedTitle || row.sharedUrl, source: row.sharedSource } : null,
    post: post ? { id: post.id, title: post.headline || post.body.replace(/\s+/g, " ").slice(0, 100), by: post.author.username } : null,
  };
}

export type ConversationSummary = {
  id: string;
  other: { id: string; username: string | null; displayName: string | null } | null;
  last: { text: string; mine: boolean; at: string } | null;
  unread: number;
};

/** A person's conversations, the most recent first, each with how many messages they have not seen. */
export async function conversationsFor(userId: string): Promise<ConversationSummary[]> {
  const memberships = await db.conversationMember.findMany({
    where: { userId },
    orderBy: { conversation: { lastMessageAt: "desc" } },
    take: 100,
    select: {
      lastReadAt: true,
      conversation: {
        select: {
          id: true,
          members: { where: { userId: { not: userId } }, select: { user: { select: { id: true, username: true, displayName: true } } } },
          messages: { orderBy: { createdAt: "desc" }, take: 1, select: { body: true, senderId: true, createdAt: true, sharedTitle: true, sharedPostId: true } },
        },
      },
    },
  });
  return Promise.all(
    memberships.map(async ({ lastReadAt, conversation }) => {
      const last = conversation.messages[0];
      const unread = await db.message.count({ where: { conversationId: conversation.id, senderId: { not: userId }, ...(lastReadAt ? { createdAt: { gt: lastReadAt } } : {}) } });
      return {
        id: conversation.id,
        other: conversation.members[0]?.user ?? null,
        last: last ? { text: last.body || (last.sharedTitle ? `Shared: ${last.sharedTitle}` : last.sharedPostId ? "Shared a post" : ""), mine: last.senderId === userId, at: last.createdAt.toISOString() } : null,
        unread,
      };
    }),
  );
}

/** How many messages are waiting for this person, across all their conversations. */
export async function unreadCount(userId: string): Promise<number> {
  const memberships = await db.conversationMember.findMany({ where: { userId }, select: { conversationId: true, lastReadAt: true } });
  let total = 0;
  for (const membership of memberships) {
    total += await db.message.count({ where: { conversationId: membership.conversationId, senderId: { not: userId }, ...(membership.lastReadAt ? { createdAt: { gt: membership.lastReadAt } } : {}) } });
  }
  return total;
}

export type Thread = {
  id: string;
  other: { id: string; username: string | null; displayName: string | null } | null;
  messages: ShownMessage[];
  /** Why the viewer cannot write here just now, or null if they can. */
  closed: string | null;
  blockedByMe: boolean;
};

/**
 * One conversation, for one of its two members (null for anyone else), oldest message first. Reading it marks it read.
 * `after`: only the messages newer than this one (for a page that is already showing the rest).
 */
export async function thread(viewerId: string, conversationId: string, options: { after?: string | null } = {}): Promise<Thread | null> {
  const conversation = await db.conversation.findUnique({
    where: { id: conversationId },
    select: { id: true, members: { select: { userId: true, user: { select: { id: true, username: true, displayName: true } } } } },
  });
  if (!conversation || !conversation.members.some((member) => member.userId === viewerId)) return null;
  const other = conversation.members.find((member) => member.userId !== viewerId)?.user ?? null;

  let newerThan: Date | null = null;
  if (options.after) {
    const marker = await db.message.findFirst({ where: { id: options.after, conversationId }, select: { createdAt: true } });
    newerThan = marker?.createdAt ?? null;
  }
  const rows = await db.message.findMany({
    where: { conversationId, ...(newerThan ? { createdAt: { gt: newerThan } } : {}) },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: messageSelect,
  });
  await db.conversationMember.update({ where: { conversationId_userId: { conversationId, userId: viewerId } }, data: { lastReadAt: new Date() } });

  const blockedByMe = other ? (await db.block.count({ where: { blockerId: viewerId, blockedId: other.id } })) > 0 : false;
  const closed = !other ? "This person has left Prosophic." : blockedByMe ? "You have blocked this person." : await whyNotMessage(viewerId, other.id);
  return { id: conversation.id, other, messages: rows.reverse().map((row) => shown(row, viewerId)), closed, blockedByMe };
}

/** Deletes a message. Only the person who sent it can. */
export async function deleteMessage(userId: string, messageId: string): Promise<boolean> {
  const removed = await db.message.deleteMany({ where: { id: messageId, senderId: userId } });
  return removed.count === 1;
}

/** Blocks or unblocks someone. Returns whether they are now blocked. */
export async function setBlocked(blockerId: string, blockedId: string, blocked: boolean): Promise<boolean> {
  if (blockerId === blockedId) return false;
  if (!blocked) {
    await db.block.deleteMany({ where: { blockerId, blockedId } });
    return false;
  }
  if (!(await db.user.count({ where: { id: blockedId } }))) return false;
  await db.block.upsert({ where: { blockerId_blockedId: { blockerId, blockedId } }, update: {}, create: { blockerId, blockedId } });
  return true;
}

export async function setMessagesFrom(userId: string, value: string): Promise<void> {
  if (!MESSAGES_FROM.includes(value as MessagesFrom)) throw new MessageError("Choose who may message you.");
  await db.user.update({ where: { id: userId }, data: { messagesFrom: value as MessagesFrom } });
}
