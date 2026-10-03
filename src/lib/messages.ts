// Private messages: between two people, or in a group of up to twenty.
//
// - Only the members of a conversation can read it. No page, feed, search or AI feature reads messages: nothing in
//   here is sent to the fact-check or to anyone else. The one exception is a message a member reports: the moderators
//   then see that message, and only that one (lib/moderation.ts).
// - Who may START a conversation with someone, or add them to a group, is that person's choice (everyone, only people
//   they follow, nobody). Once they have written back in a two-person conversation, either can write.
// - Either person can block the other, which stops two-person messages both ways, keeps them out of groups the other
//   starts, and hides the other's messages in groups they share.
// - A message can carry something shared (a news article, or a post on Prosophic) and a photo, stripped of its hidden
//   details like any other upload.
// - A message can be deleted by whoever sent it. Deleting an account deletes the messages it sent.
import { z } from "zod";

import { db } from "@/lib/db";
import { MESSAGE_MAX } from "@/lib/message-limits";
import { getStorage } from "@/lib/storage";

export { MESSAGE_MAX };
/** Messages one person may send in an hour, and conversations they may start in a day: a brake on flooding. */
export const MESSAGES_PER_HOUR = 120;
export const NEW_CONVERSATIONS_PER_DAY = 30;
/** The most people in a group, counting whoever started it. */
export const GROUP_MAX = 20;
export const GROUP_TITLE_MAX = 80;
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

const contentInput = {
  body: z.string().trim().max(MESSAGE_MAX, `A message can be ${MESSAGE_MAX} characters at most.`).default(""),
  share: shareInput.optional(),
  mediaId: z.string().min(1).max(64).optional(),
};
const hasContent = (input: { body: string; share?: unknown; mediaId?: string }) => input.body.length > 0 || Boolean(input.share) || Boolean(input.mediaId);

const sendInput = z
  .object({ toUserId: z.string().min(1).max(64).optional(), conversationId: z.string().min(1).max(64).optional(), ...contentInput })
  .refine((input) => Boolean(input.toUserId) !== Boolean(input.conversationId), "Say who the message is for.")
  .refine(hasContent, "Write something first.");

const groupInput = z
  .object({ userIds: z.array(z.string().min(1).max(64)).min(2, "A group needs at least two other people.").max(GROUP_MAX - 1, `A group can have ${GROUP_MAX} people at most.`), title: z.string().trim().max(GROUP_TITLE_MAX).optional(), ...contentInput })
  .refine(hasContent, "Write something first.");

const pairKey = (a: string, b: string) => (a < b ? `${a}:${b}` : `${b}:${a}`);

async function blockedEitherWay(a: string, b: string): Promise<boolean> {
  return (await db.block.count({ where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] } })) > 0;
}

/** May `fromId` bring `toId` into a new conversation (two-person or group)? Null if so; otherwise why not. */
async function whyNotInvite(fromId: string, toId: string): Promise<string | null> {
  if (fromId === toId) return "That is you.";
  const target = await db.user.findUnique({ where: { id: toId }, select: { username: true, messagesFrom: true } });
  if (!target?.username) return "That person is not on Prosophic.";
  const closed = `@${target.username} is not taking messages.`;
  if (await blockedEitherWay(fromId, toId)) return closed;
  if (target.messagesFrom === "NOBODY") return closed;
  if (target.messagesFrom === "FOLLOWING") {
    const follows = await db.follow.findFirst({ where: { followerId: toId, userId: fromId }, select: { id: true } });
    if (!follows) return `@${target.username} only takes messages from people they follow.`;
  }
  return null;
}

/**
 * May `fromId` write to `toId` (two people)? Null if so; otherwise why not, in words for the person asking. (The reason
 * never says that they were blocked: only that the person is not taking messages.)
 */
export async function whyNotMessage(fromId: string, toId: string): Promise<string | null> {
  if (fromId === toId) return "That is you.";
  const target = await db.user.findUnique({ where: { id: toId }, select: { username: true } });
  if (!target?.username) return "That person is not on Prosophic.";
  const closed = "This person is not taking messages.";
  if (await blockedEitherWay(fromId, toId)) return closed;
  // someone who has written to you can always be answered
  const existing = await db.conversation.findUnique({ where: { pairKey: pairKey(fromId, toId) }, select: { messages: { where: { senderId: toId }, take: 1, select: { id: true } } } });
  if (existing?.messages.length) return null;
  const why = await whyNotInvite(fromId, toId);
  return why ? why.replace(`@${target.username}`, "This person") : null;
}

async function checkRate(senderId: string): Promise<void> {
  if ((await db.message.count({ where: { senderId, createdAt: { gt: new Date(Date.now() - 3_600_000) } } })) >= MESSAGES_PER_HOUR) {
    throw new MessageError("You have sent a lot of messages in the last hour. Please try again a little later.");
  }
}

async function checkNewConversation(senderId: string): Promise<void> {
  const started = await db.conversation.count({ where: { createdAt: { gt: new Date(Date.now() - 86_400_000) }, messages: { some: { senderId } }, members: { some: { userId: senderId } } } });
  if (started >= NEW_CONVERSATIONS_PER_DAY) throw new MessageError("You have started a lot of conversations today. Please try again tomorrow.");
}

/** What a message carries besides its words, checked: a share, and a photo the sender uploaded and has not used elsewhere. */
async function attachments(senderId: string, input: { share?: Share; mediaId?: string }) {
  const data: { sharedUrl?: string; sharedTitle?: string; sharedSource?: string | null; sharedPostId?: string; mediaId?: string } = {};
  if (input.share?.kind === "article") {
    Object.assign(data, { sharedUrl: input.share.url, sharedTitle: input.share.title, sharedSource: input.share.source || null });
  } else if (input.share?.kind === "post") {
    const post = await db.post.findUnique({ where: { id: input.share.postId }, select: { removedAt: true } });
    if (!post || post.removedAt) throw new MessageError("That post is no longer there to share.");
    data.sharedPostId = input.share.postId;
  }
  if (input.mediaId) {
    const media = await db.mediaAsset.findUnique({ where: { id: input.mediaId }, select: { uploaderId: true, status: true, kind: true, postId: true, _count: { select: { messages: true, evidence: true, counterEvidence: true } } } });
    const unused = media && !media.postId && media._count.messages + media._count.evidence + media._count.counterEvidence === 0;
    if (!media || media.uploaderId !== senderId || media.status !== "READY" || !unused) throw new MessageError("That photo is not available. Upload it again.");
    if (media.kind !== "IMAGE") throw new MessageError("Only photos can be sent in a message.");
    data.mediaId = input.mediaId;
  }
  return data;
}

async function write(conversationId: string, senderId: string, body: string, extra: Awaited<ReturnType<typeof attachments>>) {
  const now = new Date();
  const [message] = await db.$transaction([
    db.message.create({ data: { conversationId, senderId, body, ...extra, createdAt: now }, select: { id: true } }),
    db.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: now } }),
    db.conversationMember.update({ where: { conversationId_userId: { conversationId, userId: senderId } }, data: { lastReadAt: now } }),
  ]);
  return message.id;
}

/** Sends a message: in a conversation the sender is in, or to one person (starting the conversation if need be). */
export async function sendMessage(senderId: string, raw: unknown): Promise<{ conversationId: string; messageId: string }> {
  const parsed = sendInput.safeParse(raw);
  if (!parsed.success) throw new MessageError(parsed.error.issues[0]?.message ?? "That message could not be sent.");
  const input = parsed.data;

  let conversationId = input.conversationId ?? null;
  if (conversationId) {
    const conversation = await db.conversation.findUnique({ where: { id: conversationId }, select: { isGroup: true, members: { select: { userId: true } } } });
    if (!conversation || !conversation.members.some((member) => member.userId === senderId)) throw new MessageError("That conversation is not yours.");
    if (!conversation.isGroup) {
      const toId = conversation.members.find((member) => member.userId !== senderId)?.userId;
      if (!toId) throw new MessageError("The other person has left Prosophic.");
      const reason = await whyNotMessage(senderId, toId);
      if (reason) throw new MessageError(reason);
    }
  } else {
    const reason = await whyNotMessage(senderId, input.toUserId!);
    if (reason) throw new MessageError(reason);
  }
  await checkRate(senderId);
  const extra = await attachments(senderId, input);

  if (!conversationId) {
    const key = pairKey(senderId, input.toUserId!);
    const existing = await db.conversation.findUnique({ where: { pairKey: key }, select: { id: true } });
    if (existing) {
      conversationId = existing.id;
    } else {
      await checkNewConversation(senderId);
      const created = await db.conversation.create({ data: { pairKey: key, startedById: senderId, members: { create: [{ userId: senderId }, { userId: input.toUserId! }] } }, select: { id: true } });
      conversationId = created.id;
    }
  }
  return { conversationId, messageId: await write(conversationId, senderId, input.body, extra) };
}

/** Starts a group conversation with a first message. Everyone added must be taking messages from its starter. */
export async function startGroup(senderId: string, raw: unknown): Promise<{ conversationId: string; messageId: string }> {
  const parsed = groupInput.safeParse(raw);
  if (!parsed.success) throw new MessageError(parsed.error.issues[0]?.message ?? "That group could not be started.");
  const input = parsed.data;
  const others = [...new Set(input.userIds)].filter((id) => id !== senderId);
  if (others.length < 2) throw new MessageError("A group needs at least two other people.");
  for (const id of others) {
    const reason = await whyNotInvite(senderId, id);
    if (reason) throw new MessageError(reason);
  }
  await checkRate(senderId);
  await checkNewConversation(senderId);
  const extra = await attachments(senderId, input);
  const created = await db.conversation.create({
    data: { isGroup: true, title: input.title || null, startedById: senderId, members: { create: [senderId, ...others].map((userId) => ({ userId })) } },
    select: { id: true },
  });
  return { conversationId: created.id, messageId: await write(created.id, senderId, input.body, extra) };
}

/** Adds someone to a group the adder is in, if they are taking messages from the adder. */
export async function addToGroup(userId: string, conversationId: string, newMemberId: string): Promise<void> {
  const conversation = await db.conversation.findUnique({ where: { id: conversationId }, select: { isGroup: true, members: { select: { userId: true } } } });
  if (!conversation?.isGroup || !conversation.members.some((member) => member.userId === userId)) throw new MessageError("That group is not yours.");
  if (conversation.members.some((member) => member.userId === newMemberId)) throw new MessageError("They are already in this group.");
  if (conversation.members.length >= GROUP_MAX) throw new MessageError(`A group can have ${GROUP_MAX} people at most.`);
  const reason = await whyNotInvite(userId, newMemberId);
  if (reason) throw new MessageError(reason);
  await db.conversationMember.create({ data: { conversationId, userId: newMemberId } });
}

/** Leaves a group. The messages already sent stay for the others; a group nobody is left in is deleted. */
export async function leaveGroup(userId: string, conversationId: string): Promise<void> {
  const conversation = await db.conversation.findUnique({ where: { id: conversationId }, select: { isGroup: true, members: { select: { userId: true } } } });
  if (!conversation?.isGroup || !conversation.members.some((member) => member.userId === userId)) throw new MessageError("That group is not yours.");
  await db.conversationMember.delete({ where: { conversationId_userId: { conversationId, userId } } });
  if (conversation.members.length <= 1) await db.conversation.delete({ where: { id: conversationId } });
}

const messageSelect = {
  id: true,
  senderId: true,
  body: true,
  sharedUrl: true,
  sharedTitle: true,
  sharedSource: true,
  removedAt: true,
  createdAt: true,
  sender: { select: { username: true, displayName: true } },
  media: { select: { id: true, altText: true, status: true } },
  sharedPost: { select: { id: true, headline: true, body: true, removedAt: true, author: { select: { username: true } } } },
} as const;

export type ShownMessage = {
  id: string;
  mine: boolean;
  from: { username: string | null; displayName: string | null };
  body: string;
  at: string;
  removed: boolean;
  article: { url: string; title: string; source: string | null } | null;
  post: { id: string; title: string; by: string | null } | null;
  photo: { id: string; alt: string | null } | null;
};

type MessageRow = {
  id: string;
  senderId: string;
  body: string;
  sharedUrl: string | null;
  sharedTitle: string | null;
  sharedSource: string | null;
  removedAt: Date | null;
  createdAt: Date;
  sender: { username: string | null; displayName: string | null };
  media: { id: string; altText: string | null; status: string } | null;
  sharedPost: { id: string; headline: string | null; body: string; removedAt: Date | null; author: { username: string | null } } | null;
};

function shown(row: MessageRow, viewerId: string): ShownMessage {
  const removed = Boolean(row.removedAt);
  const post = !removed && row.sharedPost && !row.sharedPost.removedAt ? row.sharedPost : null;
  return {
    id: row.id,
    mine: row.senderId === viewerId,
    from: row.sender,
    body: removed ? "" : row.body,
    at: row.createdAt.toISOString(),
    removed,
    article: !removed && row.sharedUrl ? { url: row.sharedUrl, title: row.sharedTitle || row.sharedUrl, source: row.sharedSource } : null,
    post: post ? { id: post.id, title: post.headline || post.body.replace(/\s+/g, " ").slice(0, 100), by: post.author.username } : null,
    photo: !removed && row.media && row.media.status === "READY" ? { id: row.media.id, alt: row.media.altText } : null,
  };
}

type Person = { id: string; username: string | null; displayName: string | null };

export type ConversationSummary = {
  id: string;
  isGroup: boolean;
  /** What the conversation is called: the group's name, or the other people's names. */
  name: string;
  /** In a two-person conversation, the other person (null if they have left Prosophic). */
  other: Person | null;
  last: { text: string; mine: boolean; at: string } | null;
  unread: number;
};

const nameOf = (person: Pick<Person, "username" | "displayName">) => person.displayName || (person.username ? `@${person.username}` : "Someone");

function conversationName(isGroup: boolean, title: string | null, others: Person[]): string {
  if (isGroup) return title || (others.length ? others.slice(0, 3).map(nameOf).join(", ") + (others.length > 3 ? ` and ${others.length - 3} more` : "") : "A group");
  return others[0] ? nameOf(others[0]) : "Someone who has left Prosophic";
}

/** What has not been seen by this person in a conversation (messages from people they blocked are not counted). */
async function unseen(userId: string, conversationId: string, lastReadAt: Date | null, blocked: string[]): Promise<number> {
  return db.message.count({ where: { conversationId, senderId: { notIn: [userId, ...blocked] }, ...(lastReadAt ? { createdAt: { gt: lastReadAt } } : {}) } });
}

const blockedBy = async (userId: string) => (await db.block.findMany({ where: { blockerId: userId }, select: { blockedId: true } })).map((row) => row.blockedId);

/** A person's conversations, the most recent first, each with how many messages they have not seen. */
export async function conversationsFor(userId: string): Promise<ConversationSummary[]> {
  const blocked = await blockedBy(userId);
  const memberships = await db.conversationMember.findMany({
    where: { userId },
    orderBy: { conversation: { lastMessageAt: "desc" } },
    take: 100,
    select: {
      lastReadAt: true,
      conversation: {
        select: {
          id: true,
          isGroup: true,
          title: true,
          members: { where: { userId: { not: userId } }, select: { user: { select: { id: true, username: true, displayName: true } } } },
          messages: { where: { senderId: { notIn: blocked } }, orderBy: { createdAt: "desc" }, take: 1, select: { body: true, senderId: true, createdAt: true, sharedTitle: true, sharedPostId: true, mediaId: true, removedAt: true } },
        },
      },
    },
  });
  return Promise.all(
    memberships.map(async ({ lastReadAt, conversation }) => {
      const others = conversation.members.map((member) => member.user);
      const last = conversation.messages[0];
      const text = !last ? "" : last.removedAt ? "A message was removed" : last.body || (last.sharedTitle ? `Shared: ${last.sharedTitle}` : last.sharedPostId ? "Shared a post" : last.mediaId ? "Sent a photo" : "");
      return {
        id: conversation.id,
        isGroup: conversation.isGroup,
        name: conversationName(conversation.isGroup, conversation.title, others),
        other: conversation.isGroup ? null : others[0] ?? null,
        last: last ? { text, mine: last.senderId === userId, at: last.createdAt.toISOString() } : null,
        unread: await unseen(userId, conversation.id, lastReadAt, blocked),
      };
    }),
  );
}

/** How many messages are waiting for this person, across all their conversations. */
export async function unreadCount(userId: string): Promise<number> {
  const [memberships, blocked] = await Promise.all([db.conversationMember.findMany({ where: { userId }, select: { conversationId: true, lastReadAt: true } }), blockedBy(userId)]);
  let total = 0;
  for (const membership of memberships) total += await unseen(userId, membership.conversationId, membership.lastReadAt, blocked);
  return total;
}

export type Thread = {
  id: string;
  isGroup: boolean;
  name: string;
  /** In a two-person conversation, the other person; in a group, null. */
  other: Person | null;
  /** Everyone else in the conversation. */
  members: Person[];
  messages: ShownMessage[];
  /** Why the viewer cannot write here just now, or null if they can. */
  closed: string | null;
  blockedByMe: boolean;
};

/**
 * One conversation, for one of its members (null for anyone else), oldest message first. Reading it marks it read.
 * `after`: only the messages newer than this one (for a page that is already showing the rest).
 */
export async function thread(viewerId: string, conversationId: string, options: { after?: string | null } = {}): Promise<Thread | null> {
  const conversation = await db.conversation.findUnique({
    where: { id: conversationId },
    select: { id: true, isGroup: true, title: true, members: { select: { userId: true, user: { select: { id: true, username: true, displayName: true } } } } },
  });
  if (!conversation || !conversation.members.some((member) => member.userId === viewerId)) return null;
  const members = conversation.members.filter((member) => member.userId !== viewerId).map((member) => member.user);
  const other = conversation.isGroup ? null : members[0] ?? null;
  const blocked = await blockedBy(viewerId);

  let newerThan: Date | null = null;
  if (options.after) {
    const marker = await db.message.findFirst({ where: { id: options.after, conversationId }, select: { createdAt: true } });
    newerThan = marker?.createdAt ?? null;
  }
  const rows = await db.message.findMany({
    // (in a group, the messages of someone the viewer blocked are not shown to them)
    where: { conversationId, senderId: { notIn: blocked }, ...(newerThan ? { createdAt: { gt: newerThan } } : {}) },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: messageSelect,
  });
  await db.conversationMember.update({ where: { conversationId_userId: { conversationId, userId: viewerId } }, data: { lastReadAt: new Date() } });

  const blockedByMe = other ? blocked.includes(other.id) : false;
  const closed = conversation.isGroup ? null : !other ? "This person has left Prosophic." : blockedByMe ? "You have blocked this person." : await whyNotMessage(viewerId, other.id);
  return { id: conversation.id, isGroup: conversation.isGroup, name: conversationName(conversation.isGroup, conversation.title, members), other, members, messages: rows.reverse().map((row) => shown(row, viewerId)), closed, blockedByMe };
}

/** Deletes a message, and the photo sent with it. Only the person who sent it can. */
export async function deleteMessage(userId: string, messageId: string): Promise<boolean> {
  const message = await db.message.findFirst({ where: { id: messageId, senderId: userId }, select: { id: true, media: { select: { id: true, storageKey: true } } } });
  if (!message) return false;
  await db.message.delete({ where: { id: messageId } });
  if (message.media) {
    await db.mediaAsset.delete({ where: { id: message.media.id } }).catch(() => undefined);
    await getStorage().delete(message.media.storageKey).catch(() => undefined);
  }
  return true;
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

/** May this person see a photo sent in a message? Only the members of the conversation it was sent in. */
export async function mayViewMessagePhoto(viewerId: string, mediaId: string): Promise<boolean> {
  return (await db.message.count({ where: { mediaId, removedAt: null, conversation: { members: { some: { userId: viewerId } } } } })) > 0;
}
