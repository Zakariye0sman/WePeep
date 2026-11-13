// Muting (the owner, 15 October 2026, in the place of "Mute" on the list of what other platforms have): a person, or a
// word or phrase. What a muted person posts, comments and reposts, and whatever has a muted word in it, stays out of
// the muter's feeds and clips, folds away in comments (one tap shows it), and a muted person's doings notify nobody
// who muted them. Nobody is told they were muted, and they can still see and write to the person who muted them: a
// block is the stronger thing (lib/messages/index.ts), and keeps out of the blocker's feeds all a mute does (12 November
// 2026, from the review of the app: blocking someone had left their posts in the blocker's feeds, as no other app does).
// Only the person who muted sees their lists (Settings).
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { take } from "@/lib/moderation/limits";

/** A sentence the person can act on. */
export class MuteError extends Error {}

/** How long a muted word may be, and how many a person may keep. */
export const WORD_MAX = 60;
export const WORDS_MAX = 100;

/** Mutes someone, or unmutes them. Returns whether they are muted now. Nobody mutes themselves. */
export async function toggleMute(muterId: string, mutedId: string): Promise<boolean> {
  take("mute", muterId);
  if (muterId === mutedId || !(await db.user.findUnique({ where: { id: mutedId }, select: { id: true } }))) return false;
  const key = { muterId_mutedId: { muterId, mutedId } };
  if (await db.mute.findUnique({ where: key, select: { mutedId: true } })) {
    await db.mute.delete({ where: key });
    return false;
  }
  await db.mute.create({ data: { muterId, mutedId } });
  return true;
}

/** A word as it is kept: its spaces tidied, in small letters. */
export function tidyWord(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().toLowerCase();
}

export async function addMutedWord(userId: string, raw: string): Promise<void> {
  take("mute", userId);
  const word = tidyWord(raw);
  if (!word) throw new MuteError("Write the word or phrase to mute.");
  if (word.length > WORD_MAX) throw new MuteError(`Keep it to ${WORD_MAX} characters.`);
  if ((await db.mutedWord.count({ where: { userId } })) >= WORDS_MAX) throw new MuteError(`You can mute ${WORDS_MAX} words and phrases. Take one off first.`);
  await db.mutedWord.upsert({ where: { userId_word: { userId, word } }, create: { userId, word }, update: {} });
}

export async function removeMutedWord(userId: string, wordId: string): Promise<void> {
  await db.mutedWord.deleteMany({ where: { id: wordId, userId } });
}

/** What a person keeps out of their sight: the people they muted, and the words. */
export type Quiet = { people: string[]; words: string[] };
export const NOTHING_MUTED: Quiet = { people: [], words: [] };

export async function quietFor(userId: string | null | undefined): Promise<Quiet> {
  if (!userId) return NOTHING_MUTED;
  const [people, blocked, words] = await Promise.all([
    db.mute.findMany({ where: { muterId: userId }, select: { mutedId: true } }),
    db.block.findMany({ where: { blockerId: userId }, select: { blockedId: true } }),
    db.mutedWord.findMany({ where: { userId }, select: { word: true } }),
  ]);
  return { people: [...new Set([...people.map((mute) => mute.mutedId), ...blocked.map((block) => block.blockedId)])], words: words.map((one) => one.word) };
}

/** The posts left out for someone who muted these people and words (an empty condition when nothing is muted). */
export function quietWhere(quiet: Quiet): Prisma.PostWhereInput {
  return {
    // (never an anonymous post for who wrote it: muting someone and seeing a post go would say whose it is)
    ...(quiet.people.length ? { OR: [{ anonymous: true }, { authorId: { notIn: quiet.people } }] } : {}),
    ...(quiet.words.length ? { NOT: quiet.words.flatMap((word) => [{ body: { contains: word, mode: "insensitive" as const } }, { headline: { contains: word, mode: "insensitive" as const } }]) } : {}),
  };
}

/** Whether a piece of writing has one of the muted words in it (small letters and capitals alike). */
export function hasMutedWord(text: string, words: readonly string[]): boolean {
  if (!words.length) return false;
  const lower = text.toLowerCase();
  return words.some((word) => lower.includes(word));
}
