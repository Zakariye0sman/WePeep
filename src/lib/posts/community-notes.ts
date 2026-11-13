// Community notes (the owner's spec, 29 October 2026: "Context section above comments with community notes and
// sources"). Anyone whose account is at least NOTE_ACCOUNT_DAYS old may propose a note on a post: what readers should
// know, and a source if they have one. It waits, seen by those who may rate it, until NOTE_SHOWN_FROM other people found
// it helpful and at least twice as many did as did not; then it is shown in the post's Context, saying it comes from
// people on WePeep. A note never changes a post's label or where it appears: labels come from verifiers and the
// evidence (lib/posts/labels.ts). Nobody rates their own note, and a post's author neither writes nor rates one on it.
//
// No longer added or rated, since 13 November 2026 (the owner, from the review of the app: "Community notes and
// counter-evidence do the same job"): what disagrees with a post goes on the claim it disputes, with its evidence, where
// it can move the label (lib/claims). The notes already shown stay, as they were, and a moderator can still take one away.
import { db } from "@/lib/db";

export const NOTE_ACCOUNT_DAYS = 7;
export const NOTE_SHOWN_FROM = 3;
export const NOTE_TEXT_MIN = 10;
export const NOTE_TEXT_MAX = 500;

/** Whether a note is shown, from how it was rated. Pure, for the tests. */
export const noteShown = (helpful: number, notHelpful: number): boolean => helpful >= NOTE_SHOWN_FROM && helpful >= notHelpful * 2;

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
