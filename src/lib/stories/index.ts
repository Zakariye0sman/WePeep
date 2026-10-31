// Stories (the owner, 22 October 2026: "users stories ... people with stories have a gradient green outline. And you
// can tap on it and see it and message and like it or share it ... And you can create duets on stories."). A story is
// a picture, a short video, or a few words on a colour, up for a day and then gone, with its file (STORY_HOURS,
// lib/stories/rules.ts; housekeeping sweeps them).
//
// Who sees them: their author, and the people who follow them, unless either has blocked the other; someone who muted
// the author does not have them in their row. They are seen in the row along the top of the Inbox (people with
// something new first, ringed in green; what has all been seen, ringed in grey) and from the ring on a profile picture.
// Its author sees how many people saw each one and how many liked it: numbers, never who (StorySeen is kept only so
// that a person's ring says what is new to them). A like tells the author (STORY_LIKE); an answer is a private message
// (it says which story it answers). A duet answers a story side by side: the two play together while the first is up.
//
// Since the owner's spec of 29 October 2026 (batch 7): a story can be for close friends alone (lib/social/close-friends.ts:
// nobody else sees it, or knows it is there); it can carry a poll or a question (lib/stories/stickers.ts); and its
// author can keep it in a highlight on their profile, where it stays after its day, with its file, until they take it out.
import { z } from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { LimitError, take } from "@/lib/moderation/limits";
import { MessageError, sendMessage } from "@/lib/messages";
import { notify } from "@/lib/notifications";
import { STORY_HOURS, STORY_TEXT_MAX, backgroundOf, type DuetOf, type StoryMedia } from "@/lib/stories/rules";
import { ANSWER_MAX, answerWords, pollShares, readPoll, readQuestion, type StoryPoll } from "@/lib/stories/stickers";
import { CLIP_MAX_SECONDS } from "@/lib/clips/rules";

/** A sentence the person can act on. */
export class StoryError extends Error {}

const up = (now: Date) => ({ expiresAt: { gt: now } });
/** The stories `viewerId` may see of those someone may see: a close-friends one only if they are on its author's list. */
const forViewer = (viewerId: string) => ({ OR: [{ closeFriends: false }, { authorId: viewerId }, { author: { closeFriends: { some: { friendId: viewerId } } } }] });

/** The people either of whom has blocked the other. */
async function blockedEitherWay(userId: string): Promise<Set<string>> {
  const rows = await db.block.findMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] }, select: { blockerId: true, blockedId: true } });
  return new Set(rows.map((row) => (row.blockerId === userId ? row.blockedId : row.blockerId)));
}

/** Whether `viewerId` may see `authorId`'s stories: their own; or they follow them, and neither has blocked the other. */
export async function maySee(viewerId: string, authorId: string): Promise<boolean> {
  if (viewerId === authorId) return true;
  const [follows, blocked] = await Promise.all([
    db.follow.count({ where: { followerId: viewerId, userId: authorId } }),
    db.block.count({ where: { OR: [{ blockerId: viewerId, blockedId: authorId }, { blockerId: authorId, blockedId: viewerId }] } }),
  ]);
  return follows > 0 && blocked === 0;
}

/**
 * May this person open a story's picture or video? Exactly those the story is for: kept in a highlight, whoever may see
 * its owner's profile; otherwise, until its day is up, whoever may see their stories, and for close friends alone, those.
 */
export async function mayViewStoryFile(viewerId: string | null, mediaId: string, now = new Date()): Promise<boolean> {
  const story = await db.story.findUnique({ where: { mediaId }, select: { authorId: true, closeFriends: true, expiresAt: true, highlightId: true } });
  if (!story) return false;
  if (viewerId === story.authorId) return true;
  if (story.highlightId && !story.closeFriends) return !viewerId || !(await blockedEitherWay(viewerId)).has(story.authorId);
  if (!viewerId || story.expiresAt <= now) return false;
  if (story.closeFriends && !(await db.closeFriend.count({ where: { userId: story.authorId, friendId: viewerId } }))) return false;
  return maySee(viewerId, story.authorId);
}

/** `closeFriends`: something new of theirs is for their close friends (the ring says so). */
export type StoryPerson = { id: string; username: string; displayName: string | null; avatarId: string | null; unseen: boolean; closeFriends?: boolean };

/**
 * The row along the top of the Inbox: whether the person has stories up themselves, and the people they follow who
 * have (not blocked either way, not muted), those with something new to them first, then the newest.
 */
export async function storyRow(viewerId: string, now = new Date()): Promise<{ mine: number; people: StoryPerson[] }> {
  const [mine, followed, blocked, muted] = await Promise.all([
    db.story.count({ where: { authorId: viewerId, ...up(now), ...shownWhere() } }),
    db.follow.findMany({ where: { followerId: viewerId, userId: { not: null } }, select: { userId: true } }),
    blockedEitherWay(viewerId),
    db.mute.findMany({ where: { muterId: viewerId }, select: { mutedId: true } }),
  ]);
  const away = new Set([...blocked, ...muted.map((row) => row.mutedId)]);
  const ids = followed.flatMap((row) => (row.userId && !away.has(row.userId) ? [row.userId] : []));
  if (ids.length === 0) return { mine, people: [] };
  const stories = await db.story.findMany({
    where: { AND: [{ authorId: { in: ids }, ...up(now), ...shownWhere() }, forViewer(viewerId)] },
    orderBy: { createdAt: "desc" },
    select: { authorId: true, createdAt: true, closeFriends: true, seen: { where: { userId: viewerId }, select: { userId: true } }, author: { select: { id: true, username: true, displayName: true, avatarId: true } } },
  });
  const people = new Map<string, StoryPerson & { latest: number }>();
  for (const story of stories) {
    if (!story.author.username) continue;
    const held = people.get(story.authorId) ?? { id: story.author.id, username: story.author.username, displayName: story.author.displayName, avatarId: story.author.avatarId, unseen: false, closeFriends: false, latest: story.createdAt.getTime() };
    held.unseen ||= story.seen.length === 0;
    held.closeFriends ||= story.closeFriends && story.seen.length === 0;
    held.latest = Math.max(held.latest, story.createdAt.getTime());
    people.set(story.authorId, held);
  }
  const ordered = [...people.values()].sort((a, b) => Number(b.unseen) - Number(a.unseen) || b.latest - a.latest);
  return { mine, people: ordered.map((person) => ({ id: person.id, username: person.username, displayName: person.displayName, avatarId: person.avatarId, unseen: person.unseen, closeFriends: person.closeFriends })) };
}

/** Only a story whose picture or video is ready to be shown (a video is still being worked on for a moment). */
function shownWhere() {
  return { OR: [{ mediaId: null }, { media: { status: "READY" as const } }] };
}

export type ShownStory = {
  id: string;
  text: string | null;
  background: string | null;
  createdAt: string;
  media: StoryMedia | null;
  /** The story it answers side by side, while that one is up and the viewer may see it. */
  duetOf: { id: string; text: string | null; background: string | null; media: StoryMedia | null; by: string } | null;
  /** It answered a story that is gone now (or that the viewer may not see). */
  duetGone: boolean;
  liked: boolean;
  /** For its author only: how many saw it and how many liked it. */
  views: number | null;
  likes: number | null;
  /** For close friends alone. */
  closeFriends: boolean;
  /** Its poll: the question and answers, the viewer's own choice, and how it stands (once they chose; its author always). */
  poll: (StoryPoll & { chosen: number | null; shares: number[] | null; votes: number | null }) | null;
  /** A question for viewers to answer (answers come to its author as messages). */
  question: string | null;
  /** For its author: the highlight it is kept in, if any. */
  highlight: { id: string; title: string } | null;
};

const mediaSelect = { select: { id: true, kind: true, status: true, width: true, height: true, durationSeconds: true } } as const;
const asMedia = (media: { id: string; kind: string; status: string; width: number | null; height: number | null; durationSeconds: number | null } | null): StoryMedia | null =>
  media && media.status === "READY" && (media.kind === "IMAGE" || media.kind === "VIDEO") ? { id: media.id, kind: media.kind, width: media.width, height: media.height, durationSeconds: media.durationSeconds } : null;

/**
 * One person's stories that the viewer may see, in the order they were made; null when there are none up, or the viewer
 * may not see them.
 */
export async function storiesOf(viewerId: string, username: string, now = new Date()): Promise<{ author: { id: string; username: string; displayName: string | null; avatarId: string | null }; stories: ShownStory[]; mine: boolean } | null> {
  const author = await db.user.findUnique({ where: { username: username.toLowerCase() }, select: { id: true, username: true, displayName: true, avatarId: true } });
  if (!author?.username || !(await maySee(viewerId, author.id))) return null;
  const mine = author.id === viewerId;
  const rows = await db.story.findMany({ where: { AND: [{ authorId: author.id, ...up(now), ...shownWhere() }, forViewer(viewerId)] }, orderBy: { createdAt: "asc" }, select: storySelect(viewerId) });
  if (rows.length === 0) return null;
  return { author: { id: author.id, username: author.username, displayName: author.displayName, avatarId: author.avatarId }, stories: await shownStories(rows, viewerId, mine, now), mine };
}

const storySelect = (viewerId: string) => ({
  id: true,
  text: true,
  background: true,
  createdAt: true,
  views: true,
  duet: true,
  closeFriends: true,
  poll: true,
  question: true,
  highlight: { select: { id: true, title: true } },
  media: mediaSelect,
  likes: { where: { userId: viewerId }, select: { userId: true } },
  votes: { select: { userId: true, option: true } },
  _count: { select: { likes: true } },
  duetOf: { select: { id: true, authorId: true, text: true, background: true, expiresAt: true, media: mediaSelect, author: { select: { username: true, displayName: true } } } },
}) as const;

type StoryRow = Prisma.StoryGetPayload<{ select: ReturnType<typeof storySelect> }>;

/** Stories as the viewer is shown them (`mine`: theirs, so with how they were seen and their poll's standing). */
async function shownStories(rows: StoryRow[], viewerId: string, mine: boolean, now: Date): Promise<ShownStory[]> {
  const stories: ShownStory[] = [];
  for (const row of rows) {
    const first = row.duetOf && row.duetOf.expiresAt > now && (await maySee(viewerId, row.duetOf.authorId)) ? row.duetOf : null;
    const poll = readPoll(row.poll);
    const chosen = row.votes.find((vote) => vote.userId === viewerId)?.option ?? null;
    const counts = [0, 1].map((option) => row.votes.filter((vote) => vote.option === option).length);
    stories.push({
      id: row.id,
      text: row.text,
      background: row.background,
      createdAt: row.createdAt.toISOString(),
      media: asMedia(row.media),
      duetOf: first ? { id: first.id, text: first.text, background: first.background, media: asMedia(first.media), by: first.author.displayName || (first.author.username ? `@${first.author.username}` : "someone") } : null,
      duetGone: row.duet && !first,
      liked: row.likes.length > 0,
      views: mine ? row.views : null,
      likes: mine ? row._count.likes : null,
      closeFriends: row.closeFriends,
      // (how it stands: for those who chose, and its author; never who chose what)
      poll: poll ? { ...poll, chosen, shares: chosen !== null || mine ? pollShares(counts) : null, votes: chosen !== null || mine ? row.votes.length : null } : null,
      question: row.question,
      highlight: mine ? row.highlight : null,
    });
  }
  return stories;
}

/** A story someone may answer with a duet (the camera shows it beside what they record), or null. */
export async function storyToAnswer(viewerId: string, storyId: string, now = new Date()): Promise<DuetOf | null> {
  const story = await db.story.findFirst({ where: { AND: [{ id: storyId, ...up(now), ...shownWhere() }, forViewer(viewerId)] }, select: { id: true, authorId: true, text: true, background: true, media: mediaSelect, author: { select: { username: true, displayName: true } } } });
  if (!story || !(await maySee(viewerId, story.authorId))) return null;
  return { id: story.id, media: asMedia(story.media), text: story.text, background: story.background, by: story.author.displayName || (story.author.username ? `@${story.author.username}` : "someone") };
}

/** Whether a person has stories up that the viewer may see (the ring on their profile picture). */
export async function hasStories(viewerId: string | null | undefined, authorId: string, now = new Date()): Promise<"new" | "seen" | null> {
  if (!viewerId || !(await maySee(viewerId, authorId))) return null;
  const stories = await db.story.findMany({ where: { AND: [{ authorId, ...up(now), ...shownWhere() }, forViewer(viewerId)] }, select: { seen: { where: { userId: viewerId }, select: { userId: true } } } });
  if (stories.length === 0) return null;
  return viewerId !== authorId && stories.some((story) => story.seen.length === 0) ? "new" : "seen";
}

const storyInput = z
  .object({
    mediaId: z.string().min(1).max(64).optional(),
    text: z.string().trim().max(STORY_TEXT_MAX, `A story's words can be ${STORY_TEXT_MAX} characters at most.`).optional(),
    background: z.string().max(16).optional(),
    duetOfId: z.string().min(1).max(64).optional(),
    closeFriends: z.boolean().optional(),
    poll: z.unknown().optional(),
    question: z.string().max(200).optional(),
  })
  .refine((input) => Boolean(input.mediaId) || Boolean(input.text), "A story is a picture, a video, or a few words.");

/** Makes a story, up for STORY_HOURS from now. Its picture or video is one the author uploaded and has not used. */
export async function createStory(authorId: string, raw: unknown, now = new Date()): Promise<{ id: string }> {
  const parsed = storyInput.safeParse(raw);
  if (!parsed.success) throw new StoryError(parsed.error.issues[0]?.message ?? "That story could not be added.");
  const input = parsed.data;
  try {
    take("story", authorId);
  } catch (error) {
    if (error instanceof LimitError) throw new StoryError(error.message);
    throw error;
  }
  if (input.mediaId) {
    const file = await db.mediaAsset.findFirst({
      where: { id: input.mediaId, uploaderId: authorId, postId: null, story: { is: null }, avatarOf: { is: null }, coverOf: { is: null }, messages: { none: {} } },
      select: { kind: true, status: true, durationSeconds: true },
    });
    if (!file || file.status === "FAILED") throw new StoryError("That picture or video is not available. Take it again.");
    if (file.kind !== "IMAGE" && file.kind !== "VIDEO") throw new StoryError("A story is a picture or a video.");
    if (file.kind === "VIDEO" && file.durationSeconds !== null && file.durationSeconds > CLIP_MAX_SECONDS + 1) throw new StoryError("That video is too long for a story.");
  }
  const poll = input.poll === undefined || input.poll === null ? null : readPoll(input.poll);
  if (input.poll && !poll) throw new StoryError("A poll is a question and two different answers.");
  const question = input.question ? readQuestion(input.question) : null;
  if (poll && question) throw new StoryError("A story can have a poll or a question, not both.");
  if (input.duetOfId) {
    const first = await db.story.findFirst({ where: { id: input.duetOfId, ...up(now) }, select: { authorId: true } });
    if (!first || !(await maySee(authorId, first.authorId))) throw new StoryError("The story you were answering is no longer up.");
  }
  const story = await db.story.create({
    data: {
      authorId,
      mediaId: input.mediaId ?? null,
      text: input.text || null,
      background: input.mediaId ? null : backgroundOf(input.background),
      duetOfId: input.duetOfId ?? null,
      duet: Boolean(input.duetOfId),
      closeFriends: input.closeFriends === true,
      poll: poll ?? undefined,
      question,
      createdAt: now,
      expiresAt: new Date(now.getTime() + STORY_HOURS * 3_600_000),
    },
    select: { id: true },
  });
  return story;
}

/** Takes one's own story down before its day is up. Its file goes with the other files nobody uses. */
export async function deleteStory(authorId: string, storyId: string): Promise<boolean> {
  return (await db.story.deleteMany({ where: { id: storyId, authorId } })).count > 0;
}

/** A story seen: noted once for the viewer (so it is not new to them again), and one more on its count, never for its author. */
/** A story up that the viewer may see, or null. */
async function storyFor(viewerId: string, storyId: string, now: Date) {
  const story = await db.story.findFirst({ where: { AND: [{ id: storyId, ...up(now) }, forViewer(viewerId)] }, select: { authorId: true, poll: true, question: true } });
  return story && (await maySee(viewerId, story.authorId)) ? story : null;
}

export async function seeStory(viewerId: string, storyId: string, now = new Date()): Promise<void> {
  const story = await db.story.findFirst({ where: { AND: [{ id: storyId, ...up(now) }, forViewer(viewerId)] }, select: { authorId: true } });
  if (!story || !(await maySee(viewerId, story.authorId))) return;
  const before = await db.storySeen.findUnique({ where: { storyId_userId: { storyId, userId: viewerId } }, select: { storyId: true } });
  if (before) return;
  await db.storySeen.create({ data: { storyId, userId: viewerId } });
  if (story.authorId !== viewerId) await db.story.update({ where: { id: storyId }, data: { views: { increment: 1 } } });
}

/** Likes a story or takes the like back (`liked`: which, or the other of what it is). Its author is told of a like. */
export async function likeStory(viewerId: string, storyId: string, liked?: boolean, now = new Date()): Promise<boolean> {
  const story = await storyFor(viewerId, storyId, now);
  if (!story) throw new StoryError("That story is no longer up.");
  const was = Boolean(await db.storyLike.findUnique({ where: { storyId_userId: { storyId, userId: viewerId } }, select: { storyId: true } }));
  const wanted = liked ?? !was;
  if (wanted === was) return was;
  if (wanted) {
    take("like", viewerId);
    await db.storyLike.create({ data: { storyId, userId: viewerId } });
    if (story.authorId !== viewerId) await notify({ userId: story.authorId, kind: "STORY_LIKE", actorId: viewerId });
  } else {
    await db.storyLike.delete({ where: { storyId_userId: { storyId, userId: viewerId } } });
  }
  return wanted;
}

/** Answers a story in a private message to its author, saying which story it answers. */
export async function replyToStory(viewerId: string, storyId: string, body: string, now = new Date()): Promise<{ conversationId: string }> {
  const story = await storyFor(viewerId, storyId, now);
  if (!story) throw new StoryError("That story is no longer up.");
  if (story.authorId === viewerId) throw new StoryError("This is your own story.");
  try {
    const sent = await sendMessage(viewerId, { toUserId: story.authorId, body });
    await db.message.update({ where: { id: sent.messageId }, data: { storyId } });
    return { conversationId: sent.conversationId };
  } catch (error) {
    if (error instanceof MessageError || error instanceof LimitError) throw new StoryError(error.message);
    throw error;
  }
}

/** Chooses an answer in a story's poll (once: it cannot be changed). Returns how it now stands. */
export async function voteOnStory(viewerId: string, storyId: string, option: number, now = new Date()): Promise<number[]> {
  const story = await storyFor(viewerId, storyId, now);
  const poll = story ? readPoll(story.poll) : null;
  if (!story || !poll) throw new StoryError("That poll is no longer up.");
  if (story.authorId === viewerId) throw new StoryError("This is your own poll.");
  if (option !== 0 && option !== 1) throw new StoryError("Choose one of the two answers.");
  await db.storyVote.upsert({ where: { storyId_userId: { storyId, userId: viewerId } }, create: { storyId, userId: viewerId, option }, update: {} });
  const votes = await db.storyVote.groupBy({ by: ["option"], where: { storyId }, _count: { _all: true } });
  return pollShares([0, 1].map((one) => votes.find((row) => row.option === one)?._count._all ?? 0));
}

/** Answers a story's question: a private message to its author, saying which story and question. */
export async function answerStoryQuestion(viewerId: string, storyId: string, answer: string, now = new Date()): Promise<{ conversationId: string }> {
  const story = await storyFor(viewerId, storyId, now);
  if (!story?.question) throw new StoryError("That question is no longer up.");
  const said = answer.replace(/\s+/g, " ").trim().slice(0, ANSWER_MAX);
  if (!said) throw new StoryError("Write your answer.");
  return replyToStory(viewerId, storyId, answerWords(story.question, said), now);
}

// ---------------------------------------------------------------- highlights (the spec: "Highlights saved to the profile")

export const HIGHLIGHT_TITLE_MAX = 30;
export const HIGHLIGHTS_MAX = 20;

/** Keeps one of one's own stories in a highlight (one already made, or a new one with this title). Never a close-friends story. */
export async function addToHighlight(ownerId: string, storyId: string, into: { highlightId?: string; title?: string }): Promise<string> {
  const story = await db.story.findFirst({ where: { id: storyId, authorId: ownerId }, select: { closeFriends: true } });
  if (!story) throw new StoryError("That story is no longer up.");
  if (story.closeFriends) throw new StoryError("A story for close friends cannot go on your profile.");
  let highlightId = into.highlightId ?? null;
  if (highlightId) {
    if (!(await db.highlight.count({ where: { id: highlightId, ownerId } }))) throw new StoryError("That highlight is not there any more.");
  } else {
    const title = (into.title ?? "").replace(/\s+/g, " ").trim().slice(0, HIGHLIGHT_TITLE_MAX);
    if (!title) throw new StoryError("Give the highlight a title.");
    if ((await db.highlight.count({ where: { ownerId } })) >= HIGHLIGHTS_MAX) throw new StoryError(`You have ${HIGHLIGHTS_MAX} highlights. Take one away first.`);
    highlightId = (await db.highlight.create({ data: { ownerId, title }, select: { id: true } })).id;
  }
  await db.story.update({ where: { id: storyId }, data: { highlightId } });
  return highlightId;
}

/** Takes a story out of its highlight: past its day, it then goes. A highlight left empty goes too. */
export async function takeOutOfHighlight(ownerId: string, storyId: string, now = new Date()): Promise<void> {
  const story = await db.story.findFirst({ where: { id: storyId, authorId: ownerId }, select: { highlightId: true } });
  if (!story?.highlightId) return;
  await db.story.update({ where: { id: storyId }, data: { highlightId: null } });
  await db.story.deleteMany({ where: { id: storyId, expiresAt: { lte: now } } });
  if (!(await db.story.count({ where: { highlightId: story.highlightId } }))) await db.highlight.deleteMany({ where: { id: story.highlightId } });
}

/** Takes a highlight away: its stories past their day go with it. */
export async function deleteHighlight(ownerId: string, highlightId: string, now = new Date()): Promise<void> {
  const highlight = await db.highlight.findFirst({ where: { id: highlightId, ownerId }, select: { id: true } });
  if (!highlight) return;
  await db.story.updateMany({ where: { highlightId }, data: { highlightId: null } });
  await db.highlight.delete({ where: { id: highlightId } });
  await expireStories(now);
}

/** Someone's highlights, as their profile shows them (to anyone not blocked either way): a title, a cover, how many. */
export async function highlightsOf(ownerId: string, viewerId: string | null | undefined) {
  if (viewerId && viewerId !== ownerId && (await blockedEitherWay(viewerId)).has(ownerId)) return [];
  const rows = await db.highlight.findMany({
    where: { ownerId, stories: { some: shownWhere() } },
    orderBy: { createdAt: "asc" },
    select: { id: true, title: true, stories: { where: shownWhere(), orderBy: { createdAt: "asc" }, take: 1, select: { text: true, background: true, media: mediaSelect } }, _count: { select: { stories: true } } },
  });
  return rows.map((row) => ({ id: row.id, title: row.title, count: row._count.stories, cover: row.stories[0] ? { media: asMedia(row.stories[0].media), text: row.stories[0].text, background: row.stories[0].background } : null }));
}

/** A highlight's stories, for whoever may see its owner's profile (not blocked either way), in the order they were made. */
export async function highlightStories(viewerId: string, highlightId: string, now = new Date()) {
  const highlight = await db.highlight.findUnique({ where: { id: highlightId }, select: { id: true, title: true, owner: { select: { id: true, username: true, displayName: true, avatarId: true } } } });
  if (!highlight?.owner.username) return null;
  if (viewerId !== highlight.owner.id && (await blockedEitherWay(viewerId)).has(highlight.owner.id)) return null;
  const mine = viewerId === highlight.owner.id;
  const rows = await db.story.findMany({ where: { highlightId, closeFriends: false, ...shownWhere() }, orderBy: { createdAt: "asc" }, select: storySelect(viewerId) });
  if (!rows.length) return null;
  return { id: highlight.id, title: highlight.title, author: { ...highlight.owner, username: highlight.owner.username }, mine, stories: await shownStories(rows, viewerId, mine, now) };
}

/** The stories past their day, deleted (with what was seen and liked of them), but those kept in a highlight. Their files then go as nobody's. */
export async function expireStories(now = new Date()): Promise<number> {
  return (await db.story.deleteMany({ where: { expiresAt: { lte: now }, highlightId: null } })).count;
}
