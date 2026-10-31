// Community notes (the owner's spec, 29 October 2026: "Context section above comments with community notes and
// sources"). Anyone whose account is at least NOTE_ACCOUNT_DAYS old may propose a note on a post: what readers should
// know, and a source if they have one. It waits, seen by those who may rate it, until NOTE_SHOWN_FROM other people found
// it helpful and at least twice as many did as did not; then it is shown in the post's Context, saying it comes from
// people on Prosophic. A note never changes a post's label or where it appears: labels come from verifiers and the
// evidence (lib/posts/labels.ts). Nobody rates their own note, and a post's author neither writes nor rates one on it.
import { db } from "@/lib/db";
import { LimitError, take } from "@/lib/moderation/limits";

export const NOTE_ACCOUNT_DAYS = 7;
export const NOTE_SHOWN_FROM = 3;
export const NOTE_TEXT_MIN = 10;
export const NOTE_TEXT_MAX = 500;

export class NoteError extends Error {}

/** Whether a note is shown, from how it was rated. Pure, for the tests. */
export const noteShown = (helpful: number, notHelpful: number): boolean => helpful >= NOTE_SHOWN_FROM && helpful >= notHelpful * 2;

async function mayTakePart(userId: string, postAuthorId: string, now: Date): Promise<void> {
  if (userId === postAuthorId) throw new NoteError("This is your own post.");
  const person = await db.user.findUnique({ where: { id: userId }, select: { createdAt: true } });
  if (!person || now.getTime() - person.createdAt.getTime() < NOTE_ACCOUNT_DAYS * 86_400_000) throw new NoteError(`Accounts can add and rate notes from ${NOTE_ACCOUNT_DAYS} days old.`);
}

/** Proposes a note on a post: one to a person, changed by writing it again. */
export async function addNote(userId: string, postId: string, input: { text: string; sourceUrl?: string | null }, now = new Date()): Promise<void> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, removedAt: true, parentId: true } });
  if (!post || post.removedAt || post.parentId) throw new NoteError("That post is no longer up.");
  await mayTakePart(userId, post.authorId, now);
  const text = input.text.trim();
  if (text.length < NOTE_TEXT_MIN) throw new NoteError("Say what readers should know, in a sentence or two.");
  if (text.length > NOTE_TEXT_MAX) throw new NoteError(`Keep it under ${NOTE_TEXT_MAX} characters.`);
  let sourceUrl: string | null = input.sourceUrl?.trim() || null;
  if (sourceUrl) {
    try {
      const { protocol } = new URL(sourceUrl);
      if (protocol !== "https:" && protocol !== "http:") sourceUrl = null;
    } catch {
      sourceUrl = null;
    }
    if (!sourceUrl) throw new NoteError("That source is not a web address.");
  }
  try {
    take("settings", userId);
  } catch (error) {
    if (error instanceof LimitError) throw new NoteError(error.message);
    throw error;
  }
  // (written again, it is a new note: ratings of the old words do not carry over)
  await db.communityNoteVote.deleteMany({ where: { note: { postId, authorId: userId } } });
  await db.communityNote.upsert({ where: { postId_authorId: { postId, authorId: userId } }, create: { postId, authorId: userId, text, sourceUrl }, update: { text, sourceUrl, createdAt: now, removedAt: null } });
}

/** Rates a note helpful or not. */
export async function rateNote(userId: string, noteId: string, helpful: boolean, now = new Date()): Promise<void> {
  const note = await db.communityNote.findUnique({ where: { id: noteId }, select: { authorId: true, removedAt: true, post: { select: { authorId: true } } } });
  if (!note || note.removedAt) throw new NoteError("That note is no longer there.");
  if (note.authorId === userId) throw new NoteError("This is your own note.");
  await mayTakePart(userId, note.post.authorId, now);
  await db.communityNoteVote.upsert({ where: { noteId_userId: { noteId, userId } }, create: { noteId, userId, helpful }, update: { helpful } });
}

/** A moderator takes a note away. */
export async function removeNote(noteId: string, now = new Date()): Promise<void> {
  await db.communityNote.updateMany({ where: { id: noteId }, data: { removedAt: now } });
}

/** A post's notes: those shown, and, for someone who may rate, those waiting that they have not rated. */
export async function notesOn(postId: string, viewerId: string | null) {
  const rows = await db.communityNote.findMany({
    where: { postId, removedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, text: true, sourceUrl: true, authorId: true, votes: { select: { userId: true, helpful: true } } },
  });
  const rated = rows.map((row) => {
    const helpful = row.votes.filter((vote) => vote.helpful).length;
    return { id: row.id, text: row.text, sourceUrl: row.sourceUrl, helpful, shown: noteShown(helpful, row.votes.length - helpful), mine: row.authorId === viewerId, voted: row.votes.some((vote) => vote.userId === viewerId) };
  });
  return {
    shown: rated.filter((row) => row.shown).map(({ id, text, sourceUrl, helpful }) => ({ id, text, sourceUrl, helpful })),
    waiting: viewerId ? rated.filter((row) => !row.shown && !row.mine && !row.voted).map(({ id, text, sourceUrl }) => ({ id, text, sourceUrl })) : [],
    mine: rated.some((row) => row.mine),
  };
}
