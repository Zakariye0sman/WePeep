// Private messages: between two people, or in a group of up to twenty.
//
// - Only the members of a conversation can read it. No page, feed, search or AI feature reads messages: nothing in
//   here is sent to the fact-check or to anyone else. The one exception is a message a member reports: the moderators
//   then see that message, and only that one (lib/moderation/index.ts).
// - Who may START a conversation with someone, or add them to a group, is that person's choice (everyone, only people
//   they follow, nobody). Once they have written back in a two-person conversation, either can write.
// - REQUESTS. A conversation started by someone its other member does not follow does not go into that member's
//   inbox: it waits among their requests, where they accept it, decline it, or block whoever sent it. Until they
//   accept, the sender can write only a few messages, is not told that anything was read, and what came with those
//   messages (a photo, a link, a shared post) is held back from the person asked. Being added to a group by someone
//   you do not follow is a request in the same way.
// - Each member has their own view of a conversation: they can mute it (it stops counting among their unread
//   messages), and delete it from their own inbox (what was said so far is no longer shown to THEM; the others keep it).
// - Either person can block the other, which stops two-person messages both ways, keeps them out of groups the other
//   starts, and hides the other's messages in groups they share.
// - A message can answer an earlier one in particular, and can carry something shared (a news article, or a post on
//   WePeep) and a photo, stripped of its hidden details like any other upload.
// - Whether a message has been SEEN is shown to its sender only when both people allow it, and so is when someone was
//   last here (Settings, "Privacy"): anyone who hides theirs does not see other people's.
// - A message can be deleted by whoever sent it. Deleting an account deletes the messages it sent.
import { z } from "zod";

import { db } from "@/lib/db";
import { mayStartConversation } from "@/lib/safety/comments";
import { enqueue } from "@/lib/jobs/queue";
import { PUSH_MESSAGE_JOB, pushReady } from "@/lib/notifications/push-jobs";
import { RULES, allowed, limitFor } from "@/lib/moderation/limits";
import { isHere, tell } from "@/lib/notifications/live";
import { MESSAGE_MAX } from "@/lib/messages/limits";
import { sentToMany } from "@/lib/moderation/spam";
import { copyUpload } from "@/lib/media/upload";
import { getStorage } from "@/lib/storage";
import { EMOJI } from "@/lib/site/emoji";
import { pollAnswers } from "@/lib/posts/poll-rules";

export { MESSAGE_MAX };
/** Messages one person may send in an hour, and conversations they may start in a day: a brake on flooding. */
export const MESSAGES_PER_HOUR = 120;
export const NEW_CONVERSATIONS_PER_DAY = 30;
/** How many messages someone may send in a conversation the other person has not accepted yet. */
export const REQUEST_MESSAGES_MAX = 3;
/** The most people in a group, counting whoever started it. */
export const GROUP_MAX = 20;
export const GROUP_TITLE_MAX = 80;
export const MESSAGES_FROM = ["EVERYONE", "FOLLOWING", "NOBODY"] as const;
export type MessagesFrom = (typeof MESSAGES_FROM)[number];
export const MESSAGES_FROM_LABEL: Record<MessagesFrom, string> = { EVERYONE: "Anyone on WePeep", FOLLOWING: "Only people I follow", NOBODY: "Nobody" };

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
  /** The earlier message this one answers. */
  replyToId: z.string().min(1).max(64).optional(),
  /** A poll (in a group only): the message's words are its question; its answers as a post's are (lib/posts/poll-rules.ts). */
  poll: z.object({ options: pollAnswers }).optional(),
  /** A place shared ("Location"): where the sender's phone says it is, and that place in words. */
  location: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), label: z.string().trim().max(160).optional() }).optional(),
};
const hasContent = (input: { body: string; share?: unknown; mediaId?: string; location?: unknown }) => input.body.length > 0 || Boolean(input.share) || Boolean(input.mediaId) || Boolean(input.location);

const sendInput = z
  .object({ toUserId: z.string().min(1).max(64).optional(), conversationId: z.string().min(1).max(64).optional(), ...contentInput })
  .refine((input) => Boolean(input.toUserId) !== Boolean(input.conversationId), "Say who the message is for.")
  .refine(hasContent, "Write something first.");

const groupInput = z
  .object({ userIds: z.array(z.string().min(1).max(64)).min(2, "A group needs at least two other people.").max(GROUP_MAX - 1, `A group can have ${GROUP_MAX} people at most.`), title: z.string().trim().max(GROUP_TITLE_MAX).optional(), ...contentInput })
  .refine(hasContent, "Write something first.");

const pairKey = (a: string, b: string) => (a < b ? `${a}:${b}` : `${b}:${a}`);
const NOT_TAKING = "This person is not taking messages.";

async function blockedEitherWay(a: string, b: string): Promise<boolean> {
  return (await db.block.count({ where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] } })) > 0;
}

const follows = async (followerId: string, userId: string): Promise<boolean> => Boolean(await db.follow.findFirst({ where: { followerId, userId }, select: { id: true } }));

/** May `fromId` bring `toId` into a new conversation (two-person or group)? Null if so; otherwise why not. */
async function whyNotInvite(fromId: string, toId: string): Promise<string | null> {
  if (fromId === toId) return "That is you.";
  const target = await db.user.findUnique({ where: { id: toId }, select: { username: true, messagesFrom: true } });
  if (!target?.username) return "That person is not on WePeep.";
  const closed = `@${target.username} is not taking messages.`;
  if (await blockedEitherWay(fromId, toId)) return closed;
  if (target.messagesFrom === "NOBODY") return closed;
  if (target.messagesFrom === "FOLLOWING" && !(await follows(toId, fromId))) return `@${target.username} only takes messages from people they follow.`;
  // (someone they restricted, or, while their Limits are on, someone who does not follow them: lib/safety/comments.ts;
  // said no more plainly than a closed door, so a restricted person is not told)
  if (!(await mayStartConversation(fromId, toId))) return closed;
  return null;
}

/** The two-person conversation these two already have, if any, with each one's own view of it. */
async function pairOf(a: string, b: string) {
  return db.conversation.findUnique({
    where: { pairKey: pairKey(a, b) },
    select: { id: true, members: { select: { userId: true, acceptedAt: true, declinedAt: true } }, messages: { where: { senderId: b }, take: 1, select: { id: true } } },
  });
}

/**
 * May `fromId` write to `toId` (two people)? Null if so; otherwise why not, in words for the person asking. (The reason
 * never says that they were blocked, or that a request was declined: only that the person is not taking messages.)
 */
export async function whyNotMessage(fromId: string, toId: string): Promise<string | null> {
  if (fromId === toId) return "That is you.";
  const target = await db.user.findUnique({ where: { id: toId }, select: { username: true } });
  if (!target?.username) return "That person is not on WePeep.";
  if (await blockedEitherWay(fromId, toId)) return NOT_TAKING;
  const existing = await pairOf(fromId, toId);
  // someone who declined your request is not written to again (unless they write to you)
  if (existing?.members.find((member) => member.userId === toId)?.declinedAt) return NOT_TAKING;
  // someone who has written to you can always be answered
  if (existing?.messages.length) return null;
  const why = await whyNotInvite(fromId, toId);
  return why ? why.replace(`@${target.username}`, "This person") : null;
}

async function checkRate(senderId: string, body: string, conversationId: string | null): Promise<void> {
  if (!allowed("messageBurst", senderId)) throw new MessageError(RULES.messageBurst.say);
  if ((await db.message.count({ where: { senderId, createdAt: { gt: new Date(Date.now() - 3_600_000) } } })) >= MESSAGES_PER_HOUR) {
    throw new MessageError("You have sent a lot of messages in the last hour. Please try again a little later.");
  }
  if (await sentToMany(senderId, body, conversationId)) throw new MessageError("You have sent this same message to several people. Write to each person in your own words.");
}

async function checkNewConversation(senderId: string): Promise<void> {
  const [started, sender] = await Promise.all([
    db.conversation.count({ where: { createdAt: { gt: new Date(Date.now() - 86_400_000) }, startedById: senderId } }),
    db.user.findUnique({ where: { id: senderId }, select: { createdAt: true } }),
  ]);
  // (an account made today may start a third as many: a brake on accounts made to write to strangers)
  if (started >= limitFor(NEW_CONVERSATIONS_PER_DAY, sender?.createdAt)) throw new MessageError("You have started a lot of conversations today. Please try again tomorrow.");
}

/** What a message carries besides its words, checked: a share, and a photo the sender uploaded and has not used elsewhere. */
async function attachments(senderId: string, input: { share?: Share; mediaId?: string; location?: { latitude: number; longitude: number; label?: string } }) {
  const data: { sharedUrl?: string; sharedTitle?: string; sharedSource?: string | null; sharedPostId?: string; mediaId?: string; latitude?: number; longitude?: number; placeLabel?: string | null } = {};
  // (a place to within about a metre: closer than that says nothing more)
  if (input.location) {
    // (where a teen is, to the street, is not something the app carries: lib/accounts/teens.ts)
    if ((await db.user.findUnique({ where: { id: senderId }, select: { teen: true } }))?.teen) throw new MessageError("Sharing where you are is not on for your account.");
    Object.assign(data, { latitude: Number(input.location.latitude.toFixed(5)), longitude: Number(input.location.longitude.toFixed(5)), placeLabel: input.location.label || null });
  }
  if (input.share?.kind === "article") {
    Object.assign(data, { sharedUrl: input.share.url, sharedTitle: input.share.title, sharedSource: input.share.source || null });
  } else if (input.share?.kind === "post") {
    const post = await db.post.findUnique({ where: { id: input.share.postId }, select: { removedAt: true } });
    if (!post || post.removedAt) throw new MessageError("That post is no longer there to share.");
    data.sharedPostId = input.share.postId;
  }
  if (input.mediaId) {
    const media = await db.mediaAsset.findUnique({ where: { id: input.mediaId }, select: { uploaderId: true, status: true, kind: true, durationSeconds: true, postId: true, avatarOf: { select: { id: true } }, _count: { select: { messages: true, evidence: true, counterEvidence: true } } } });
    const unused = media && !media.postId && !media.avatarOf && media._count.messages + media._count.evidence + media._count.counterEvidence === 0;
    if (!media || media.uploaderId !== senderId || media.status !== "READY" || !unused) throw new MessageError("That file is not available. Send it again.");
    // (a video or a voice message: two minutes at most, as a clip)
    if ((media.kind === "VIDEO" || media.kind === "AUDIO") && (media.durationSeconds === null || media.durationSeconds > MESSAGE_MEDIA_SECONDS + 1)) {
      throw new MessageError(media.kind === "AUDIO" ? "A voice message can be two minutes long at most." : "A video in a message can be two minutes long at most.");
    }
    data.mediaId = input.mediaId;
  }
  return data;
}

/** How long a video or a voice message sent in a message may be. */
export const MESSAGE_MEDIA_SECONDS = 120;

/** The message being answered, checked: it is in this conversation. (Null: none was named, or it is gone.) */
async function answered(conversationId: string, replyToId: string | undefined): Promise<string | null> {
  if (!replyToId) return null;
  const earlier = await db.message.findFirst({ where: { id: replyToId, conversationId }, select: { id: true } });
  return earlier?.id ?? null;
}

/** Writes the message, and tells the pages the others have open. Whoever writes in a conversation has accepted it. */
async function write(conversationId: string, senderId: string, body: string, extra: Awaited<ReturnType<typeof attachments>>, replyToId: string | null, more: { poll?: string[]; forwarded?: boolean } = {}) {
  const now = new Date();
  const mine = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId: senderId } }, select: { acceptedAt: true } });
  const [message] = await db.$transaction([
    db.message.create({
      data: { conversationId, senderId, body, ...extra, replyToId, createdAt: now, forwarded: Boolean(more.forwarded), poll: more.poll ? { create: { options: { create: more.poll.map((text, position) => ({ text, position })) } } } : undefined },
      select: { id: true },
    }),
    db.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: now } }),
    db.conversationMember.update({ where: { conversationId_userId: { conversationId, userId: senderId } }, data: { lastReadAt: now, acceptedAt: mine?.acceptedAt ?? now, declinedAt: null } }),
  ]);
  const others = await db.conversationMember.findMany({ where: { conversationId, userId: { not: senderId } }, select: { userId: true, acceptedAt: true, mutedAt: true, declinedAt: true } });
  for (const other of others) tell(other.userId, { what: other.acceptedAt ? "message" : "request", conversationId });
  tell(senderId, { what: "message", conversationId });   // (their other pages)
  // ...and their phones, where they turned that on (lib/notifications/push.ts): not for a conversation they muted or declined
  if (pushReady()) {
    for (const other of others) {
      if (other.mutedAt || other.declinedAt || !(await db.pushSubscription.count({ where: { userId: other.userId } }))) continue;
      await enqueue(PUSH_MESSAGE_JOB, { userId: other.userId, senderId, conversationId, request: !other.acceptedAt }).catch((error: unknown) => console.error("a phone notification could not be queued", error));
    }
  }
  return message.id;
}

/** Sends a message: in a conversation the sender is in, or to one person (starting the conversation if need be). */
export async function sendMessage(senderId: string, raw: unknown, options: { forwarded?: boolean } = {}): Promise<{ conversationId: string; messageId: string }> {
  const parsed = sendInput.safeParse(raw);
  if (!parsed.success) throw new MessageError(parsed.error.issues[0]?.message ?? "That message could not be sent.");
  const input = parsed.data;

  let conversationId = input.conversationId ?? null;
  let toId = input.toUserId ?? null;
  let isGroup = false;
  if (conversationId) {
    const conversation = await db.conversation.findUnique({ where: { id: conversationId }, select: { isGroup: true, members: { select: { userId: true } } } });
    if (!conversation || !conversation.members.some((member) => member.userId === senderId)) throw new MessageError("That conversation is not yours.");
    isGroup = conversation.isGroup;
    if (!conversation.isGroup) {
      toId = conversation.members.find((member) => member.userId !== senderId)?.userId ?? null;
      if (!toId) throw new MessageError("The other person has left WePeep.");
    }
  }
  if (toId) {
    const reason = await whyNotMessage(senderId, toId);
    if (reason) throw new MessageError(reason);
  }
  if (input.poll && !isGroup) throw new MessageError("A poll is asked in a group.");
  if (input.poll && !input.body) throw new MessageError("Write the question first.");
  await checkRate(senderId, input.body, conversationId);
  const extra = await attachments(senderId, input);

  if (!conversationId) {
    const existing = await pairOf(senderId, toId!);
    if (existing) {
      conversationId = existing.id;
    } else {
      await checkNewConversation(senderId);
      // It goes straight into the inbox of someone who follows the sender; for anyone else it waits as a request.
      const now = new Date();
      const known = await follows(toId!, senderId);
      const created = await db.conversation.create({
        data: { pairKey: pairKey(senderId, toId!), startedById: senderId, members: { create: [{ userId: senderId, acceptedAt: now }, { userId: toId!, acceptedAt: known ? now : null }] } },
        select: { id: true },
      });
      conversationId = created.id;
    }
  }
  if (toId) {
    // While the other person has not accepted, only a few messages can be sent: a request is not a place to flood.
    const theirs = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId: toId } }, select: { acceptedAt: true } });
    if (theirs && !theirs.acceptedAt && (await db.message.count({ where: { conversationId, senderId } })) >= REQUEST_MESSAGES_MAX) {
      throw new MessageError("They have not answered your request yet. You can write again once they accept it.");
    }
  }
  return { conversationId, messageId: await write(conversationId, senderId, input.body, extra, await answered(conversationId, input.replyToId), { poll: input.poll?.options, forwarded: options.forwarded }) };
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
  if (input.poll && !input.body) throw new MessageError("Write the question first.");
  await checkRate(senderId, input.body, null);
  await checkNewConversation(senderId);
  const extra = await attachments(senderId, input);
  const now = new Date();
  // (for someone who does not follow whoever started it, the group waits among their requests)
  const members = [{ userId: senderId, acceptedAt: now as Date | null }];
  for (const userId of others) members.push({ userId, acceptedAt: (await follows(userId, senderId)) ? now : null });
  const created = await db.conversation.create({ data: { isGroup: true, title: input.title || null, startedById: senderId, members: { create: members } }, select: { id: true } });
  return { conversationId: created.id, messageId: await write(created.id, senderId, input.body, extra, null, { poll: input.poll?.options }) };
}

/** Adds someone to a group the adder is in, if they are taking messages from the adder. */
export async function addToGroup(userId: string, conversationId: string, newMemberId: string): Promise<void> {
  const conversation = await db.conversation.findUnique({ where: { id: conversationId }, select: { isGroup: true, members: { select: { userId: true } } } });
  if (!conversation?.isGroup || !conversation.members.some((member) => member.userId === userId)) throw new MessageError("That group is not yours.");
  if (conversation.members.some((member) => member.userId === newMemberId)) throw new MessageError("They are already in this group.");
  if (conversation.members.length >= GROUP_MAX) throw new MessageError(`A group can have ${GROUP_MAX} people at most.`);
  const reason = await whyNotInvite(userId, newMemberId);
  if (reason) throw new MessageError(reason);
  const known = await follows(newMemberId, userId);
  await db.conversationMember.create({ data: { conversationId, userId: newMemberId, acceptedAt: known ? new Date() : null } });
  tell(newMemberId, { what: known ? "message" : "request", conversationId });
}

/** Leaves a group. The messages already sent stay for the others; a group nobody is left in is deleted. */
export async function leaveGroup(userId: string, conversationId: string): Promise<void> {
  const conversation = await db.conversation.findUnique({ where: { id: conversationId }, select: { isGroup: true, members: { select: { userId: true } } } });
  if (!conversation?.isGroup || !conversation.members.some((member) => member.userId === userId)) throw new MessageError("That group is not yours.");
  await db.conversationMember.delete({ where: { conversationId_userId: { conversationId, userId } } });
  if (conversation.members.length <= 1) await db.conversation.delete({ where: { id: conversationId } });
}

// ---------------------------------------------------------------- a member's own view of a conversation

async function membership(userId: string, conversationId: string) {
  const member = await db.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
    select: { acceptedAt: true, conversation: { select: { isGroup: true } } },
  });
  if (!member) throw new MessageError("That conversation is not yours.");
  return member;
}

/** Takes a request into the inbox. (The person who sent it is not told: they see it when an answer comes.) */
export async function acceptRequest(userId: string, conversationId: string): Promise<void> {
  const member = await membership(userId, conversationId);
  if (member.acceptedAt) return;
  await db.conversationMember.update({ where: { conversationId_userId: { conversationId, userId } }, data: { acceptedAt: new Date(), declinedAt: null } });
  tell(userId, { what: "message", conversationId });
}

/**
 * Declines a request. Between two people: what was sent is no longer shown to the person who declined, and the
 * sender cannot write to them again unless they write first (the sender is told only that they are not taking
 * messages). A group: they are simply no longer in it.
 */
export async function declineRequest(userId: string, conversationId: string): Promise<void> {
  const member = await membership(userId, conversationId);
  if (member.acceptedAt) throw new MessageError("You have already accepted this conversation. You can delete it from your inbox, or block the person.");
  if (member.conversation.isGroup) return leaveGroup(userId, conversationId);
  const now = new Date();
  await db.conversationMember.update({ where: { conversationId_userId: { conversationId, userId } }, data: { declinedAt: now, clearedAt: now, lastReadAt: now } });
  tell(userId, { what: "request", conversationId });
}

/** Mutes a conversation, or takes the mute off: a muted one does not count among a person's unread messages. */
export async function setMuted(userId: string, conversationId: string, muted: boolean): Promise<void> {
  await membership(userId, conversationId);
  await db.conversationMember.update({ where: { conversationId_userId: { conversationId, userId } }, data: { mutedAt: muted ? new Date() : null } });
  tell(userId, { what: "message", conversationId });
}

/**
 * Deletes a conversation from a person's own inbox: what was said so far is no longer shown to them, and it stays out
 * of their inbox until something new is said. The other people keep their copy; nothing of theirs is deleted.
 */
export async function clearConversation(userId: string, conversationId: string): Promise<void> {
  await membership(userId, conversationId);
  const now = new Date();
  await db.conversationMember.update({ where: { conversationId_userId: { conversationId, userId } }, data: { clearedAt: now, lastReadAt: now } });
  tell(userId, { what: "message", conversationId });
}

// ---------------------------------------------------------------- reading

const messageSelect = {
  id: true,
  senderId: true,
  body: true,
  sharedUrl: true,
  sharedTitle: true,
  sharedSource: true,
  removedAt: true,
  createdAt: true,
  editedAt: true,
  sender: { select: { username: true, displayName: true } },
  media: { select: { id: true, altText: true, status: true, kind: true } },
  reactions: { select: { userId: true, emoji: true } },
  forwarded: true,
  latitude: true,
  longitude: true,
  placeLabel: true,
  poll: { select: { options: { orderBy: { position: "asc" }, select: { id: true, text: true, votes: { select: { userId: true, user: { select: { username: true, displayName: true } } } } } } } },
  _count: { select: { flags: true } },
  sharedPost: { select: { id: true, headline: true, body: true, removedAt: true, anonymous: true, author: { select: { username: true } } } },
  replyTo: { select: { id: true, senderId: true, body: true, sharedTitle: true, sharedPostId: true, mediaId: true, latitude: true, media: { select: { kind: true } }, removedAt: true, createdAt: true, sender: { select: { username: true, displayName: true } } } },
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
  /** A video sent with it, or a voice message (two minutes at most). */
  video: { id: string } | null;
  voice: { id: string } | null;
  /** A document (a PDF) sent with it. (Its file's name is not kept: names can say more than their sender meant.) */
  document: { id: string } | null;
  /** A place shared: where, and its name in words (as its sender was shown it). */
  location: { latitude: number; longitude: number; label: string | null } | null;
  /** A poll (in a group): each answer, how many chose it and who (the group sees that), and whether the viewer did. */
  poll: { options: { id: string; text: string; count: number; who: string[]; mine: boolean }[]; total: number } | null;
  /** Passed on from another conversation (never saying who wrote it first). */
  forwarded: boolean;
  /** In a request not yet accepted, what came with the message is held back: this says what there is. */
  held: string | null;
  /** The earlier message this one answers, as a line of it. */
  replyTo: { id: string; from: string; mine: boolean; text: string } | null;
  /** When its sender changed its words, if they did. */
  editedAt: string | null;
  /** Whether the viewer may still change its words (theirs, within EDIT_MINUTES, never reported). */
  editable: boolean;
  /** Its reactions: each emoji, how many chose it, and whether the viewer did. */
  reactions: { emoji: string; count: number; mine: boolean }[];
};

type Sender = { username: string | null; displayName: string | null };
type Gist = { body: string; sharedTitle: string | null; sharedPostId: string | null; mediaId?: string | null; media?: { kind: string } | null; latitude?: number | null; removedAt: Date | null };
type MessageRow = {
  id: string;
  senderId: string;
  body: string;
  sharedUrl: string | null;
  sharedTitle: string | null;
  sharedSource: string | null;
  removedAt: Date | null;
  createdAt: Date;
  editedAt: Date | null;
  sender: Sender;
  media: { id: string; altText: string | null; status: string; kind: string } | null;
  reactions: { userId: string; emoji: string }[];
  forwarded: boolean;
  latitude: number | null;
  longitude: number | null;
  placeLabel: string | null;
  poll: { options: { id: string; text: string; votes: { userId: string; user: Sender }[] }[] } | null;
  _count: { flags: number };
  sharedPost: { id: string; headline: string | null; body: string; removedAt: Date | null; anonymous: boolean; author: { username: string | null } } | null;
  replyTo: (Gist & { id: string; senderId: string; createdAt: Date; sender: Sender }) | null;
};

const nameOf = (person: Sender) => person.displayName || (person.username ? `@${person.username}` : "Someone");

/** A message in a line: its words, or what it carried. */
function gist(message: Gist): string {
  if (message.removedAt) return "A message was removed";
  const sent = message.media?.kind === "AUDIO" ? "Sent a voice message" : message.media?.kind === "VIDEO" ? "Sent a video" : message.media?.kind === "DOCUMENT" ? "Sent a document" : "Sent a photo";
  return message.body.replace(/\s+/g, " ").trim() || (message.sharedTitle ? `Shared: ${message.sharedTitle}` : message.sharedPostId ? "Shared a post" : message.mediaId ? sent : message.latitude != null ? "Shared a location" : "");
}

function shown(row: MessageRow, viewerId: string, view: { pending: boolean; hidden: readonly string[]; since: Date | null }): ShownMessage {
  const removed = Boolean(row.removedAt);
  const post = !removed && row.sharedPost && !row.sharedPost.removedAt ? row.sharedPost : null;
  const article = !removed && row.sharedUrl ? { url: row.sharedUrl, title: row.sharedTitle || row.sharedUrl, source: row.sharedSource } : null;
  const file = !removed && row.media && row.media.status === "READY" ? row.media : null;
  const photo = file && file.kind === "IMAGE" ? { id: file.id, alt: file.altText } : null;
  const video = file && file.kind === "VIDEO" ? { id: file.id } : null;
  const voice = file && file.kind === "AUDIO" ? { id: file.id } : null;
  const document = file && file.kind === "DOCUMENT" ? { id: file.id } : null;
  const location = !removed && row.latitude !== null && row.longitude !== null ? { latitude: row.latitude, longitude: row.longitude, label: row.placeLabel } : null;
  const poll = !removed && row.poll?.options.length
    ? {
        options: row.poll.options.map((option) => ({ id: option.id, text: option.text, count: option.votes.length, who: option.votes.map((vote) => (vote.userId === viewerId ? "You" : nameOf(vote.user))), mine: option.votes.some((vote) => vote.userId === viewerId) })),
        total: row.poll.options.reduce((sum, option) => sum + option.votes.length, 0),
      }
    : null;
  // (in a request, from someone the viewer does not follow: a photo or a link is not put in front of them unasked)
  const hold = view.pending && row.senderId !== viewerId;
  const held = hold ? [photo ? "a photo" : null, video ? "a video" : null, voice ? "a voice message" : null, document ? "a document" : null, location ? "a location" : null, article ? "a link" : null, post ? "a post" : null].filter(Boolean).join(" and ") || null : null;
  const earlier = row.replyTo && !view.hidden.includes(row.replyTo.senderId) && (!view.since || row.replyTo.createdAt > view.since) ? row.replyTo : null;
  return {
    id: row.id,
    mine: row.senderId === viewerId,
    from: row.sender,
    body: removed ? "" : row.body,
    at: row.createdAt.toISOString(),
    removed,
    article: hold ? null : article,
    // (an anonymous post says nobody's name: lib/posts/anonymous.ts)
    post: hold ? null : post ? { id: post.id, title: post.headline || post.body.replace(/\s+/g, " ").slice(0, 100), by: post.anonymous ? null : post.author.username } : null,
    photo: hold ? null : photo,
    video: hold ? null : video,
    voice: hold ? null : voice,
    document: hold ? null : document,
    location: hold ? null : location,
    poll,
    forwarded: row.forwarded,
    held,
    replyTo: earlier ? { id: earlier.id, from: nameOf(earlier.sender), mine: earlier.senderId === viewerId, text: gist(earlier).slice(0, 140) } : null,
    editedAt: row.editedAt?.toISOString() ?? null,
    editable: row.senderId === viewerId && !removed && row._count.flags === 0 && !row.poll && Date.now() - row.createdAt.getTime() < EDIT_MINUTES * 60_000,
    reactions: removed || hold ? [] : REACTIONS.map((emoji) => ({ emoji, count: row.reactions.filter((one) => one.emoji === emoji).length, mine: row.reactions.some((one) => one.emoji === emoji && one.userId === viewerId) })).filter((one) => one.count > 0),
  };
}

export type Person = { id: string; username: string | null; displayName: string | null; avatarId: string | null };
const personSelect = { id: true, username: true, displayName: true, avatarId: true } as const;

export type ConversationSummary = {
  id: string;
  isGroup: boolean;
  /** What the conversation is called: the group's name, or the other people's names. */
  name: string;
  /** In a two-person conversation, the other person (null if they have left WePeep). */
  other: Person | null;
  last: { text: string; mine: boolean; at: string } | null;
  unread: number;
  muted: boolean;
  /** Pinned to the top of the inbox; archived (out of it until something new is said). */
  pinned: boolean;
  archived: boolean;
  /** When it was looked for: the message in it that has the words looked for (null: its name has them). */
  found?: string | null;
};

function conversationName(isGroup: boolean, title: string | null, others: Person[]): string {
  if (isGroup) return title || (others.length ? others.slice(0, 3).map(nameOf).join(", ") + (others.length > 3 ? ` and ${others.length - 3} more` : "") : "A group");
  return others[0] ? nameOf(others[0]) : "Someone who has left WePeep";
}

/**
 * Of these people (each the other person in one of the viewer's conversations), those who are here now and whom the
 * viewer may be told about: the rule of "Active" in a conversation (both show when they are active, Settings or the
 * Inbox; both accepted a conversation between them; no block either way). The Inbox puts a green dot on them.
 */
export async function activeNow(viewerId: string, others: readonly string[]): Promise<Set<string>> {
  const here = [...new Set(others)].filter((id) => id !== viewerId && isHere(id));
  if (here.length === 0) return new Set();
  const me = await db.user.findUnique({ where: { id: viewerId }, select: { showActive: true } });
  if (!me?.showActive) return new Set();
  const [shown, blocks] = await Promise.all([
    db.conversationMember.findMany({
      where: { userId: { in: here }, acceptedAt: { not: null }, user: { showActive: true }, conversation: { isGroup: false, members: { some: { userId: viewerId, acceptedAt: { not: null } } } } },
      select: { userId: true },
    }),
    db.block.findMany({ where: { OR: [{ blockerId: viewerId, blockedId: { in: here } }, { blockedId: viewerId, blockerId: { in: here } }] }, select: { blockerId: true, blockedId: true } }),
  ]);
  const away = new Set(blocks.map((block) => (block.blockerId === viewerId ? block.blockedId : block.blockerId)));
  return new Set(shown.map((row) => row.userId).filter((id) => !away.has(id)));
}

/** Conversations one person may pin to the top of their inbox. */
export const PINNED_MAX = 3;

/** Archived, and nothing said in it since. */
const stillArchived = (archivedAt: Date | null, lastMessageAt: Date) => Boolean(archivedAt && lastMessageAt <= archivedAt);

/** The later of two moments either of which may be missing. */
const later = (a: Date | null, b: Date | null): Date | null => (a && b ? (a > b ? a : b) : a ?? b);

/** What has not been seen by this person in a conversation (messages from people they blocked are not counted). */
async function unseen(userId: string, conversationId: string, since: Date | null, blocked: string[]): Promise<number> {
  return db.message.count({ where: { conversationId, senderId: { notIn: [userId, ...blocked] }, ...(since ? { createdAt: { gt: since } } : {}) } });
}

const blockedBy = async (userId: string) => (await db.block.findMany({ where: { blockerId: userId }, select: { blockedId: true } })).map((row) => row.blockedId);

export const SEARCH_MESSAGES_MAX = 80;

/**
 * A person's conversations, the most recent first (in the inbox, those pinned before the rest), each with how many
 * messages they have not seen. `box`: their inbox (what they have accepted, not archived), their requests (what waits
 * for them to accept or decline), or what they archived. `query`: only the conversations whose name, or one of whose
 * messages, has these words (the archived ones looked through with the inbox).
 */
export async function conversationsFor(userId: string, options: { box?: "inbox" | "requests" | "archived"; query?: string } = {}): Promise<ConversationSummary[]> {
  const requests = options.box === "requests";
  const blocked = await blockedBy(userId);
  const memberships = await db.conversationMember.findMany({
    where: { userId, acceptedAt: requests ? null : { not: null }, ...(requests ? { declinedAt: null } : {}) },
    orderBy: { conversation: { lastMessageAt: "desc" } },
    take: 100,
    select: {
      lastReadAt: true,
      clearedAt: true,
      mutedAt: true,
      pinnedAt: true,
      archivedAt: true,
      conversation: {
        select: {
          id: true,
          isGroup: true,
          title: true,
          lastMessageAt: true,
          startedById: true,
          members: { where: { userId: { not: userId } }, select: { user: { select: personSelect } } },
        },
      },
    },
  });

  const words = (options.query ?? "").replace(/\s+/g, " ").trim().slice(0, SEARCH_MESSAGES_MAX).toLowerCase();
  const summaries: ConversationSummary[] = [];
  const pinnedAt = new Map<string, number>();
  for (const { lastReadAt, clearedAt, mutedAt, pinnedAt: pinned, archivedAt, conversation } of memberships) {
    // deleted from this person's inbox, and nothing said since: it is not in it
    if (clearedAt && conversation.lastMessageAt <= clearedAt) continue;
    // archived, and nothing said since: under "Archived", not in the inbox
    const archived = !requests && stillArchived(archivedAt, conversation.lastMessageAt);
    if (!requests && !words && archived !== (options.box === "archived")) continue;
    // (a request from someone this person has blocked is not put in front of them)
    if (requests && conversation.startedById && blocked.includes(conversation.startedById)) continue;
    const others = conversation.members.map((member) => member.user);
    const name = conversationName(conversation.isGroup, conversation.title, others);
    const visible = { conversationId: conversation.id, senderId: { notIn: blocked }, ...(clearedAt ? { createdAt: { gt: clearedAt } } : {}) };
    let found: string | null | undefined;
    if (words) {
      const inName = [name, ...others.flatMap((person) => [person.username ?? "", person.displayName ?? ""])].some((text) => text.toLowerCase().includes(words));
      const match = inName ? null : await db.message.findFirst({ where: { ...visible, removedAt: null, body: { contains: words, mode: "insensitive" as const } }, orderBy: { createdAt: "desc" }, select: { body: true } });
      if (!inName && !match) continue;
      found = match ? match.body.replace(/\s+/g, " ").trim().slice(0, 160) : null;
    }
    const last = await db.message.findFirst({ where: visible, orderBy: { createdAt: "desc" }, select: { body: true, senderId: true, createdAt: true, sharedTitle: true, sharedPostId: true, mediaId: true, latitude: true, media: { select: { kind: true } }, removedAt: true } });
    summaries.push({
      id: conversation.id,
      isGroup: conversation.isGroup,
      name,
      other: conversation.isGroup ? null : others[0] ?? null,
      // (in a request, what came with a message is held back, and so is not named either)
      last: last ? { text: requests && !last.body.trim() ? "Sent you something" : gist(last), mine: last.senderId === userId, at: last.createdAt.toISOString() } : null,
      unread: await unseen(userId, conversation.id, later(lastReadAt, clearedAt), blocked),
      muted: Boolean(mutedAt),
      pinned: Boolean(pinned) && !archived,
      archived,
      ...(words ? { found } : {}),
    });
    if (pinned && !archived) pinnedAt.set(conversation.id, pinned.getTime());
  }
  // (the pinned first, the latest pinned at the top; the rest as they were, the most recent first)
  return requests ? summaries : summaries.sort((a, b) => (pinnedAt.get(b.id) ?? 0) - (pinnedAt.get(a.id) ?? 0));
}

/** How many conversations this person has archived (and nothing said in them since). */
export async function archivedCount(userId: string): Promise<number> {
  const rows = await db.conversationMember.findMany({ where: { userId, acceptedAt: { not: null }, archivedAt: { not: null } }, select: { archivedAt: true, clearedAt: true, conversation: { select: { lastMessageAt: true } } } });
  return rows.filter((row) => stillArchived(row.archivedAt, row.conversation.lastMessageAt) && !(row.clearedAt && row.conversation.lastMessageAt <= row.clearedAt)).length;
}

/** Pins a conversation to the top of this person's inbox, or unpins it. A fourth pinned unpins the one pinned longest ago. */
export async function setPinned(userId: string, conversationId: string, pinned: boolean): Promise<void> {
  const mine = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } }, select: { acceptedAt: true } });
  if (!mine?.acceptedAt) throw new MessageError("That conversation is not in your inbox.");
  if (pinned) {
    const others = await db.conversationMember.findMany({ where: { userId, pinnedAt: { not: null }, conversationId: { not: conversationId } }, orderBy: { pinnedAt: "desc" }, select: { conversationId: true } });
    const over = others.slice(PINNED_MAX - 1).map((row) => row.conversationId);
    if (over.length) await db.conversationMember.updateMany({ where: { userId, conversationId: { in: over } }, data: { pinnedAt: null } });
  }
  // (pinned, it is in the inbox: no longer archived)
  await db.conversationMember.update({ where: { conversationId_userId: { conversationId, userId } }, data: pinned ? { pinnedAt: new Date(), archivedAt: null } : { pinnedAt: null } });
}

/** Archives a conversation (out of the inbox until something new is said in it), or brings it back to the inbox. */
/**
 * Marks a conversation unread for someone, as Instagram and WhatsApp let one (the owner, 7 November 2026): its latest
 * message from someone else counts as new again, in the Inbox and on the app's icon, until the conversation is opened.
 */
export async function markUnread(userId: string, conversationId: string): Promise<void> {
  const latest = await db.message.findFirst({ where: { conversationId, senderId: { not: userId }, removedAt: null }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  if (!latest) return;
  await db.conversationMember.updateMany({ where: { conversationId, userId }, data: { lastReadAt: new Date(latest.createdAt.getTime() - 1) } });
}

export async function setArchived(userId: string, conversationId: string, archived: boolean): Promise<void> {
  const mine = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } }, select: { acceptedAt: true } });
  if (!mine?.acceptedAt) throw new MessageError("That conversation is not in your inbox.");
  // (archived, it is no longer pinned; nothing in it is marked as read by being put away)
  await db.conversationMember.update({ where: { conversationId_userId: { conversationId, userId } }, data: archived ? { archivedAt: new Date(), pinnedAt: null } : { archivedAt: null } });
}

/** How many messages are waiting for this person in their inbox (muted and archived conversations and requests are not counted). */
export async function unreadCount(userId: string): Promise<number> {
  const [memberships, blocked] = await Promise.all([
    db.conversationMember.findMany({ where: { userId, acceptedAt: { not: null }, mutedAt: null }, select: { conversationId: true, lastReadAt: true, clearedAt: true, archivedAt: true, conversation: { select: { lastMessageAt: true } } } }),
    blockedBy(userId),
  ]);
  let total = 0;
  for (const member of memberships) {
    if (stillArchived(member.archivedAt, member.conversation.lastMessageAt)) continue;
    total += await unseen(userId, member.conversationId, later(member.lastReadAt, member.clearedAt), blocked);
  }
  return total;
}

/** How many requests are waiting for this person to accept or decline. */
export async function requestCount(userId: string): Promise<number> {
  return (await conversationsFor(userId, { box: "requests" })).length;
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
  /** It is a request the viewer has not accepted: they accept it, decline it, or block whoever sent it. */
  pending: boolean;
  /** The viewer started it and the other person has not accepted yet: how many more messages can be sent meanwhile. */
  awaiting: { left: number } | null;
  muted: boolean;
  pinned: boolean;
  archived: boolean;
  /** Between two people who both allow it: the moment up to which the other has read. */
  seenUpTo: string | null;
  /** Between two people who both allow it: whether the other is here now, and when they last were. */
  activity: { now: boolean; at: string | null } | null;
  /** Disappearing messages, if they are on: after how many hours, since when, and who set it. */
  disappearing: { hours: number; since: string; by: string } | null;
};

/**
 * One conversation, for one of its members (null for anyone else), oldest message first. Reading it marks it read
 * (not a request: a request is read without the sender being told anything).
 * `after`: only the messages newer than this one (for a page that is already showing the rest).
 */
export async function thread(viewerId: string, conversationId: string, options: { after?: string | null } = {}): Promise<Thread | null> {
  const conversation = await db.conversation.findUnique({
    where: { id: conversationId },
    select: {
      id: true,
      isGroup: true,
      title: true,
      disappearHours: true,
      disappearFrom: true,
      disappearById: true,
      lastMessageAt: true,
      members: { select: { userId: true, lastReadAt: true, acceptedAt: true, clearedAt: true, mutedAt: true, pinnedAt: true, archivedAt: true, user: { select: { ...personSelect, readReceipts: true, showActive: true, lastActiveAt: true } } } },
    },
  });
  const mine = conversation?.members.find((member) => member.userId === viewerId);
  if (!conversation || !mine) return null;
  const others = conversation.members.filter((member) => member.userId !== viewerId);
  const person = ({ id, username, displayName, avatarId }: Person): Person => ({ id, username, displayName, avatarId });
  const members = others.map((member) => person(member.user));
  const theirs = conversation.isGroup ? null : others[0] ?? null;
  const other = theirs ? person(theirs.user) : null;
  const blocked = await blockedBy(viewerId);
  const pending = !mine.acceptedAt;

  let newerThan: Date | null = mine.clearedAt;
  if (options.after) {
    const marker = await db.message.findFirst({ where: { id: options.after, conversationId }, select: { createdAt: true } });
    newerThan = later(newerThan, marker?.createdAt ?? null);
  }
  const rows = await db.message.findMany({
    // (in a group, the messages of someone the viewer blocked are not shown to them)
    where: { conversationId, senderId: { notIn: blocked }, ...(newerThan ? { createdAt: { gt: newerThan } } : {}) },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: messageSelect,
  });
  if (!pending) {
    const news = rows.some((row) => row.senderId !== viewerId && (!mine.lastReadAt || row.createdAt > mine.lastReadAt));
    await db.conversationMember.update({ where: { conversationId_userId: { conversationId, userId: viewerId } }, data: { lastReadAt: new Date() } });
    // (whoever wrote them sees, at once, that they were read: if both people allow that)
    if (news) tell(others.map((member) => member.userId), { what: "read", conversationId });
  }

  const blockedByMe = other ? blocked.includes(other.id) : false;
  const closed = conversation.isGroup ? null : !other ? "This person has left WePeep." : blockedByMe ? "You have blocked this person." : await whyNotMessage(viewerId, other.id);
  const me = await db.user.findUnique({ where: { id: viewerId }, select: { readReceipts: true, showActive: true } });
  const sent = theirs && !theirs.acceptedAt ? await db.message.count({ where: { conversationId, senderId: viewerId } }) : 0;
  return {
    id: conversation.id,
    isGroup: conversation.isGroup,
    name: conversationName(conversation.isGroup, conversation.title, members),
    other,
    members,
    messages: rows.reverse().map((row) => shown(row, viewerId, { pending, hidden: blocked, since: mine.clearedAt })),
    closed,
    blockedByMe,
    pending,
    awaiting: theirs && !theirs.acceptedAt && !pending ? { left: Math.max(0, REQUEST_MESSAGES_MAX - sent) } : null,
    muted: Boolean(mine.mutedAt),
    pinned: Boolean(mine.pinnedAt) && !stillArchived(mine.archivedAt, conversation.lastMessageAt),
    archived: stillArchived(mine.archivedAt, conversation.lastMessageAt),
    // (each of these two works both ways, and never in a request: someone who has not accepted is not watched)
    seenUpTo: theirs && theirs.acceptedAt && !pending && theirs.user.readReceipts && me?.readReceipts && theirs.lastReadAt ? theirs.lastReadAt.toISOString() : null,
    activity: theirs && theirs.acceptedAt && !pending && !blockedByMe && !closed && theirs.user.showActive && me?.showActive ? { now: isHere(theirs.userId), at: theirs.user.lastActiveAt?.toISOString() ?? null } : null,
    disappearing:
      conversation.disappearHours && conversation.disappearFrom
        ? {
            hours: conversation.disappearHours,
            since: conversation.disappearFrom.toISOString(),
            by: conversation.disappearById === viewerId ? "you" : nameOf(conversation.members.find((member) => member.userId === conversation.disappearById)?.user ?? { username: null, displayName: null }),
          }
        : null,
  };
}

// ---------------------------------------------------------------- reactions, changed words, disappearing, typing
//
// (the owner's list, 15 October 2026: "Reactions and a typing indicator", "Editing a sent message", "disappearing
// messages")

/** The reactions there are: one each, on any message of a conversation one is in (not a request not yet accepted). */
export const REACTIONS = EMOJI;   // (the one set of emoji: lib/site/emoji.ts)
/** How long after sending a message its words can still be changed. */
export const EDIT_MINUTES = 15;
/** How long disappearing messages last, in hours: a day, a week, ninety days. */
export const DISAPPEAR_HOURS = [24, 168, 2160] as const;
export const DISAPPEAR_LABEL: Record<(typeof DISAPPEAR_HOURS)[number], string> = { 24: "24 hours", 168: "7 days", 2160: "90 days" };

/** A message of a conversation the person is in and has accepted, still there: or the reason not. */
async function memberMessage(userId: string, messageId: string) {
  const message = await db.message.findUnique({ where: { id: messageId }, select: { id: true, senderId: true, conversationId: true, removedAt: true, createdAt: true, body: true, _count: { select: { flags: true } }, poll: { select: { id: true } } } });
  if (!message || message.removedAt) throw new MessageError("That message is no longer there.");
  const member = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: message.conversationId, userId } }, select: { acceptedAt: true } });
  if (!member) throw new MessageError("That message is no longer there.");
  if (!member.acceptedAt) throw new MessageError("Accept the request first.");
  return message;
}
const membersOf = async (conversationId: string) => (await db.conversationMember.findMany({ where: { conversationId }, select: { userId: true } })).map((member) => member.userId);

/** Reacts to a message: the same emoji again takes it back, another changes it. Gives back the reaction now (or null). */
export async function reactToMessage(userId: string, messageId: string, emoji: string): Promise<string | null> {
  if (!(REACTIONS as readonly string[]).includes(emoji)) throw new MessageError("Choose one of the reactions.");
  if (!allowed("react", userId)) throw new MessageError(RULES.react.say);
  const message = await memberMessage(userId, messageId);
  const key = { messageId_userId: { messageId, userId } };
  const had = await db.messageReaction.findUnique({ where: key, select: { emoji: true } });
  let now: string | null = emoji;
  if (had?.emoji === emoji) {
    await db.messageReaction.delete({ where: key });
    now = null;
  } else {
    await db.messageReaction.upsert({ where: key, update: { emoji, createdAt: new Date() }, create: { messageId, userId, emoji } });
  }
  tell(await membersOf(message.conversationId), { what: "message", conversationId: message.conversationId });
  return now;
}

/** Changes the words of one's own message: within EDIT_MINUTES of sending it, and never once it has been reported. */
export async function editMessage(userId: string, messageId: string, raw: string): Promise<void> {
  const message = await memberMessage(userId, messageId);
  if (message.senderId !== userId) throw new MessageError("Only the person who sent a message can change it.");
  if (message._count.flags > 0) throw new MessageError("This message was reported, so it cannot be changed.");
  // (a poll's question, once asked, stays as people answered it)
  if (message.poll) throw new MessageError("A poll's question cannot be changed once it is asked.");
  if (Date.now() - message.createdAt.getTime() >= EDIT_MINUTES * 60_000) throw new MessageError(`A message can be changed for ${EDIT_MINUTES} minutes after it is sent.`);
  const body = raw.replace(/\r\n/g, "\n").trim();
  if (!body) throw new MessageError("Write something, or delete the message.");
  if (body.length > MESSAGE_MAX) throw new MessageError(`A message can be ${MESSAGE_MAX} characters at most.`);
  if (body === message.body) return;
  await db.message.update({ where: { id: messageId }, data: { body, editedAt: new Date() } });
  tell(await membersOf(message.conversationId), { what: "message", conversationId: message.conversationId });
}

/** Turns disappearing messages on (after so many hours) or off, for everyone in a conversation one is in. */
export async function setDisappearing(userId: string, conversationId: string, hours: number | null): Promise<void> {
  if (hours !== null && !(DISAPPEAR_HOURS as readonly number[]).includes(hours)) throw new MessageError("Choose how long messages last.");
  const member = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } }, select: { acceptedAt: true } });
  if (!member?.acceptedAt) throw new MessageError("That conversation is no longer there.");
  if (!allowed("settings", userId)) throw new MessageError(RULES.settings.say);
  await db.conversation.update({ where: { id: conversationId }, data: hours ? { disappearHours: hours, disappearFrom: new Date(), disappearById: userId } : { disappearHours: null, disappearFrom: null, disappearById: null } });
  tell(await membersOf(conversationId), { what: "message", conversationId });
}

/**
 * Deletes the messages whose time is up in conversations with disappearing messages on (only those sent since it was
 * turned on), with their photos. One reported and not yet decided on is kept until a moderator has. Run hourly
 * (lib/site/housekeeping.ts). Gives back how many went.
 */
export async function sweepDisappearedMessages(now = new Date()): Promise<number> {
  const conversations = await db.conversation.findMany({ where: { disappearHours: { not: null }, disappearFrom: { not: null } }, select: { id: true, disappearHours: true, disappearFrom: true } });
  let gone = 0;
  for (const conversation of conversations) {
    const due = await db.message.findMany({
      where: { conversationId: conversation.id, createdAt: { gte: conversation.disappearFrom!, lt: new Date(now.getTime() - conversation.disappearHours! * 3_600_000) }, flags: { none: { status: "OPEN" } } },
      select: { id: true, media: { select: { id: true, storageKey: true } } },
      take: 500,
    });
    for (const message of due) {
      await db.message.delete({ where: { id: message.id } }).catch(() => undefined);
      if (message.media) {
        await db.mediaAsset.delete({ where: { id: message.media.id } }).catch(() => undefined);
        await getStorage().delete(message.media.storageKey).catch(() => undefined);
      }
      gone += 1;
    }
    if (due.length) tell(await membersOf(conversation.id), { what: "message", conversationId: conversation.id });
  }
  return gone;
}

/**
 * Someone is writing in a conversation: the others with it open are told who (never what), for a few seconds. Only
 * between people who have accepted the conversation and who both show when they are active (Settings): like "Active",
 * it works both ways. Nobody blocked either way is told.
 */
export async function signalTyping(userId: string, conversationId: string): Promise<void> {
  if (!allowed("typing", userId)) return;
  const members = await db.conversationMember.findMany({ where: { conversationId }, select: { userId: true, acceptedAt: true, declinedAt: true, user: { select: { showActive: true } } } });
  const me = members.find((member) => member.userId === userId);
  if (!me?.acceptedAt || !me.user.showActive) return;
  const blocks = await db.block.findMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] }, select: { blockerId: true, blockedId: true } });
  const away = new Set(blocks.map((block) => (block.blockerId === userId ? block.blockedId : block.blockerId)));
  const told = members.filter((member) => member.userId !== userId && member.acceptedAt && !member.declinedAt && member.user.showActive && !away.has(member.userId)).map((member) => member.userId);
  if (told.length) tell(told, { what: "typing", conversationId, userId });
}

/** Deletes a message, and the photo sent with it. Only the person who sent it can. */
export async function deleteMessage(userId: string, messageId: string): Promise<boolean> {
  const message = await db.message.findFirst({ where: { id: messageId, senderId: userId }, select: { id: true, conversationId: true, media: { select: { id: true, storageKey: true } } } });
  if (!message) return false;
  await db.message.delete({ where: { id: messageId } });
  if (message.media) {
    await db.mediaAsset.delete({ where: { id: message.media.id } }).catch(() => undefined);
    await getStorage().delete(message.media.storageKey).catch(() => undefined);
  }
  const members = await db.conversationMember.findMany({ where: { conversationId: message.conversationId }, select: { userId: true } });
  tell(members.map((member) => member.userId), { what: "message", conversationId: message.conversationId });
  return true;
}

/**
 * Passes a message on ("Forward"): to another conversation, or to one person. Its words, what it shares, its file (a
 * copy, so each conversation keeps its own) and its place go, marked as forwarded, never saying who wrote it first. Not
 * a message removed, a poll, one set to disappear, or one in a request not accepted. The usual brakes apply (the same
 * words sent to many people are refused).
 */
export async function forwardMessage(userId: string, messageId: string, to: { conversationId?: string; toUserId?: string }): Promise<{ conversationId: string; messageId: string }> {
  const message = await db.message.findUnique({
    where: { id: messageId },
    select: {
      body: true, sharedUrl: true, sharedTitle: true, sharedSource: true, sharedPostId: true, mediaId: true, latitude: true, longitude: true, placeLabel: true, removedAt: true, createdAt: true,
      poll: { select: { id: true } },
      conversation: { select: { disappearHours: true, disappearFrom: true, members: { where: { userId }, select: { acceptedAt: true } } } },
    },
  });
  if (!message || !message.conversation.members[0]?.acceptedAt) throw new MessageError("That message is not there to forward.");
  if (message.removedAt) throw new MessageError("A message removed by a moderator cannot be forwarded.");
  if (message.poll) throw new MessageError("A poll cannot be forwarded.");
  const { disappearHours, disappearFrom } = message.conversation;
  if (disappearHours && disappearFrom && message.createdAt >= disappearFrom) throw new MessageError("This message is set to disappear, so it cannot be forwarded.");
  const share: Share | undefined = message.sharedPostId ? { kind: "post", postId: message.sharedPostId } : message.sharedUrl ? { kind: "article", url: message.sharedUrl, title: message.sharedTitle || message.sharedUrl, source: message.sharedSource ?? undefined } : undefined;
  const location = message.latitude !== null && message.longitude !== null ? { latitude: message.latitude, longitude: message.longitude, label: message.placeLabel ?? undefined } : undefined;
  const mediaId = message.mediaId ? await copyUpload(userId, message.mediaId).catch(() => {
    throw new MessageError("Its file could not be copied. Please try again.");
  }) : undefined;
  return sendMessage(userId, { ...to, body: message.body, share, mediaId, location }, { forwarded: true });
}

/**
 * An answer to a poll in a group (one each): chosen, changed, or taken back by choosing it again. Gives back the answer
 * now chosen, or null. Only someone in the conversation, which they have accepted.
 */
export async function answerChatPoll(userId: string, messageId: string, optionId: string): Promise<string | null> {
  const option = await db.pollOption.findFirst({ where: { id: optionId, poll: { messageId } }, select: { pollId: true, poll: { select: { message: { select: { conversationId: true, removedAt: true } } } } } });
  const message = option?.poll.message;
  if (!option || !message || message.removedAt) throw new MessageError("That poll is not there any more.");
  const { conversationId } = message;
  const member = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } }, select: { acceptedAt: true } });
  if (!member?.acceptedAt) throw new MessageError("That poll is not in a conversation of yours.");
  const key = { pollId_userId: { pollId: option.pollId, userId } };
  const before = await db.pollVote.findUnique({ where: key, select: { optionId: true } });
  const now = before?.optionId === optionId ? null : optionId;
  if (now) await db.pollVote.upsert({ where: key, create: { pollId: option.pollId, userId, optionId }, update: { optionId, createdAt: new Date() } });
  else await db.pollVote.delete({ where: key });
  tell(await membersOf(conversationId), { what: "message", conversationId });
  return now;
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
  // (on a teen's account this stays as it is: lib/accounts/teens.ts)
  await db.user.updateMany({ where: { id: userId, teen: false }, data: { messagesFrom: value as MessagesFrom } });
}

/** May this person see a photo sent in a message? Only the members of the conversation it was sent in. */
export async function mayViewMessagePhoto(viewerId: string, mediaId: string): Promise<boolean> {
  return (await db.message.count({ where: { mediaId, removedAt: null, conversation: { members: { some: { userId: viewerId } } } } })) > 0;
}
