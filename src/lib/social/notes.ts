// Notes above the Inbox (the owner's spec, 29 October 2026: "Notes or status text above the inbox"): a line someone
// leaves, up for NOTE_HOURS, seen above the Inbox by the people they follow who follow them back (never across a
// block). A tap on someone's note answers it in a private message. Only the latest note is kept.
import { db } from "@/lib/db";

export const NOTE_HOURS = 24;
export const NOTE_MAX = 60;

/** Leaves a note (empty: takes it away). */
export async function setNote(userId: string, text: string, now = new Date()): Promise<void> {
  const note = text.replace(/\s+/g, " ").trim().slice(0, NOTE_MAX);
  await db.user.update({ where: { id: userId }, data: note ? { note, noteAt: now } : { note: null, noteAt: null } });
}

export type ShownNote = { userId: string; username: string; displayName: string | null; avatarId: string | null; note: string; at: Date };

/** The viewer's own note, and the notes up of the people they follow who follow them back, the newest first. */
export async function notesFor(viewerId: string, now = new Date()): Promise<{ mine: { note: string; at: Date } | null; others: ShownNote[] }> {
  const since = new Date(now.getTime() - NOTE_HOURS * 3_600_000);
  const [me, follows, blocks] = await Promise.all([
    db.user.findUnique({ where: { id: viewerId }, select: { note: true, noteAt: true } }),
    db.follow.findMany({ where: { followerId: viewerId, userId: { not: null } }, select: { userId: true } }),
    db.block.findMany({ where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] }, select: { blockerId: true, blockedId: true } }),
  ]);
  const away = new Set(blocks.map((row) => (row.blockerId === viewerId ? row.blockedId : row.blockerId)));
  const followed = follows.flatMap((row) => (row.userId && !away.has(row.userId) ? [row.userId] : []));
  const people = followed.length
    ? await db.user.findMany({
        // (they follow the viewer back)
        where: { id: { in: followed }, noteAt: { gt: since }, note: { not: null }, username: { not: null }, followers: { some: { followerId: viewerId } }, following: { some: { userId: viewerId } } },
        orderBy: { noteAt: "desc" },
        take: 30,
        select: { id: true, username: true, displayName: true, avatarId: true, note: true, noteAt: true },
      })
    : [];
  return {
    mine: me?.note && me.noteAt && me.noteAt > since ? { note: me.note, at: me.noteAt } : null,
    others: people.map((person) => ({ userId: person.id, username: person.username!, displayName: person.displayName, avatarId: person.avatarId, note: person.note!, at: person.noteAt! })),
  };
}
