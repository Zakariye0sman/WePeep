// Finding friends from one's contacts (the owner's spec, 29 October 2026: "Find friends through contacts and invite
// friends"). Only people who chose to be found this way (Settings, Privacy: "Let people who have my email address find
// me", off unless switched on) can be found. The phone sends fingerprints of the email addresses in the contacts
// chosen (SHA-256 of each address in small letters), never the addresses or the contacts themselves; the server
// compares them with the fingerprints of the people who chose to be found, and keeps nothing of what was sent. A few
// times a day at most, so it cannot be used to go through addresses one by one.
import { createHash } from "node:crypto";

import { db } from "@/lib/db";
import { LimitError, take } from "@/lib/moderation/limits";

/** How many fingerprints one search may send. */
export const FIND_MAX = 500;

export class FindError extends Error {}

/** An email address's fingerprint, as the phone makes it too (components/people/find-friends.tsx). */
export const emailFingerprint = (email: string): string => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

/** Lets people who have one's email address find one, or stops it (the fingerprint is kept only while it is on). */
export async function setFindable(userId: string, on: boolean): Promise<void> {
  const me = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!me) return;
  await db.user.update({ where: { id: userId }, data: on && me.email ? { findableByEmail: true, emailHash: emailFingerprint(me.email) } : { findableByEmail: false, emailHash: null } });
}

/** The people among these fingerprints who chose to be found: never oneself, never across a block. */
export async function findByFingerprints(viewerId: string, fingerprints: readonly string[]) {
  try {
    take("findFriends", viewerId);
  } catch (error) {
    if (error instanceof LimitError) throw new FindError(error.message);
    throw error;
  }
  const asked = [...new Set(fingerprints.filter((one) => /^[0-9a-f]{64}$/.test(one)))].slice(0, FIND_MAX);
  if (!asked.length) return [];
  const blocks = await db.block.findMany({ where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] }, select: { blockerId: true, blockedId: true } });
  const away = [viewerId, ...blocks.map((row) => (row.blockerId === viewerId ? row.blockedId : row.blockerId))];
  const found = await db.user.findMany({
    where: { emailHash: { in: asked }, findableByEmail: true, pausedAt: null, username: { not: null }, id: { notIn: away } },
    take: FIND_MAX,
    select: { id: true, username: true, displayName: true, avatarId: true, followers: { where: { followerId: viewerId }, select: { id: true } } },
  });
  return found.map((person) => ({ id: person.id, username: person.username!, displayName: person.displayName, avatarId: person.avatarId, following: person.followers.length > 0 }));
}
