// Polls (the owner's list, 15 October 2026: "Polls"). A post of one's own (not a reply, not a clip) may ask a question
// with two to four answers, open for a day, three days or a week. Each person answers once, and cannot change it. How
// many chose each answer is shown; who chose what never is, to anyone, the poll's author included. A poll moves
// nothing: like a like, it plays no part in where a post is shown. (A poll in a group's message is the same Poll, with
// rules of its own: lib/messages, answerChatPoll.)
//
// The answers are shown to whoever cannot answer (someone not signed in, the website, the poll's author, someone who
// has answered, everyone once it has closed); the others see the answers to choose from.
import { db } from "@/lib/db";
import { take } from "@/lib/moderation/limits";
import type { PollView } from "@/lib/posts/poll-rules";

/** A sentence the person can act on. */
export class PollError extends Error {}

const pollSelect = {
  id: true,
  closesAt: true,
  post: { select: { authorId: true, removedAt: true } },
  options: { orderBy: { position: "asc" }, select: { id: true, text: true, _count: { select: { votes: true } } } },
} as const;

async function viewOf(pollId: string, viewerId: string | null | undefined): Promise<PollView | null> {
  const poll = await db.poll.findUnique({ where: { id: pollId }, select: pollSelect });
  if (!poll?.post || !poll.closesAt || poll.post.removedAt) return null;
  const mine = viewerId ? await db.pollVote.findUnique({ where: { pollId_userId: { pollId, userId: viewerId } }, select: { optionId: true } }) : null;
  const options = poll.options.map((option) => ({ id: option.id, text: option.text, votes: option._count.votes }));
  return { id: poll.id, closesAt: poll.closesAt.toISOString(), open: poll.closesAt.getTime() > Date.now(), total: options.reduce((sum, option) => sum + option.votes, 0), options, mine: mine?.optionId ?? null };
}

/** A poll, for the person looking (their own answer, if they gave one). Null: there is none, or its post is gone. */
export function pollFor(pollId: string, viewerId: string | null | undefined): Promise<PollView | null> {
  return viewOf(pollId, viewerId);
}

/** Answers a poll, once. Gives back the poll as it now stands. */
export async function answerPoll(userId: string, pollId: string, optionId: string): Promise<PollView> {
  take("vote", userId);
  const poll = await db.poll.findUnique({ where: { id: pollId }, select: { closesAt: true, post: { select: { authorId: true, removedAt: true, anonymous: true } }, options: { where: { id: optionId }, select: { id: true } } } });
  if (!poll?.post || !poll.closesAt || poll.post.removedAt) throw new PollError("This poll is no longer there.");
  if (poll.closesAt.getTime() <= Date.now()) throw new PollError("This poll has closed.");
  if (poll.options.length === 0) throw new PollError("That is not one of this poll's answers.");
  if (poll.post.authorId === userId) throw new PollError("This is your own poll: you see how people answer.");
  // (not on an anonymous post: a refusal would say who wrote it, lib/posts/anonymous.ts)
  const blocked = poll.post.anonymous ? 0 : await db.block.count({ where: { OR: [{ blockerId: userId, blockedId: poll.post.authorId }, { blockerId: poll.post.authorId, blockedId: userId }] } });
  if (blocked) throw new PollError("This poll is not open to you.");
  await db.pollVote.create({ data: { pollId, optionId, userId } }).catch((error: unknown) => {
    // (answered already, in another tab or a moment ago: the answer given first stands)
    if ((error as { code?: string }).code !== "P2002") throw error;
  });
  return (await viewOf(pollId, userId))!;
}
