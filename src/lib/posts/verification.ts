// Verifiers, their decisions and appeals (the owner's spec, 29 October 2026: "verifier roles (trained reviewers,
// trusted community members, partner newsrooms), a verification queue, and clear rules for each status", and "Appeal
// button on verification labels so reporters can dispute a 'Disputed' status").
//
// A verifier is given that role by an administrator (scripts/set-verifier.ts); moderators and administrators can verify
// too. A decision says Verified, Disputed or False, with a note of what was checked and the sources, and stands until
// another decision or a withdrawal: the post's label follows it (lib/posts/status.ts). Nobody decides on their own post.
// The author can appeal a Disputed or False label once at a time; another verifier decides the appeal.
import { db } from "@/lib/db";
import { take } from "@/lib/moderation/limits";
import { hideWhoAndWhere } from "@/lib/posts/anonymous";
import { notify } from "@/lib/notifications";
import { refreshPostStatus, STATUS_WORDS } from "@/lib/posts/status";
import type { PostStatus, Verdict } from "@/lib/posts/status";
import type { VerifierKind } from "@/generated/prisma/client";

export class VerificationError extends Error {}

export const NOTE_MIN = 10;
export const NOTE_MAX = 600;
export const SOURCES_MAX = 5;
export const REASON_MAX = 1000;

export const VERIFIER_WORDS: Record<VerifierKind, string> = {
  REVIEWER: "WePeep reviewer",
  COMMUNITY: "Trusted community member",
  NEWSROOM: "Partner newsroom",
};

/** The same inside a sentence ("a trusted community member"): WePeep keeps its capital. */
export function verifierPhrase(kind: VerifierKind): string {
  const words = VERIFIER_WORDS[kind];
  return words.startsWith("WePeep") ? words : `${words[0].toLowerCase()}${words.slice(1)}`;
}

type Person = { id: string; role: string; verifierAs: VerifierKind | null };

/** Whether this person can label posts and decide appeals, and as what. */
export function verifierKind(person: Person | null | undefined): VerifierKind | null {
  if (!person) return null;
  if (person.verifierAs) return person.verifierAs;
  return person.role === "MODERATOR" || person.role === "ADMIN" ? "REVIEWER" : null;
}

/** What the signed-in person verifies as, or null when they are not a verifier. */
export async function viewerVerifies(viewer: { id: string } | null | undefined): Promise<VerifierKind | null> {
  if (!viewer) return null;
  return verifierKind(await db.user.findUnique({ where: { id: viewer.id }, select: { id: true, role: true, verifierAs: true } }));
}

async function verifier(userId: string): Promise<Person & { kind: VerifierKind }> {
  const person = await db.user.findUnique({ where: { id: userId }, select: { id: true, role: true, verifierAs: true } });
  const kind = verifierKind(person);
  if (!person || !kind) throw new VerificationError("Only a verifier can do that.");
  return { ...person, kind };
}

/** Links given as sources: http and https only, at most SOURCES_MAX. */
export function cleanSources(raw: readonly string[]): string[] {
  const found: string[] = [];
  for (const one of raw) {
    const text = one.trim();
    if (!text) continue;
    try {
      const url = new URL(text);
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error();
      found.push(url.toString());
    } catch {
      throw new VerificationError(`That is not a link to a source: “${text.slice(0, 80)}”.`);
    }
  }
  if (found.length > SOURCES_MAX) throw new VerificationError(`Give at most ${SOURCES_MAX} sources.`);
  return found;
}

/** A verifier's decision on a post. It replaces any earlier one standing; the author is told. */
export async function decide(userId: string, postId: string, verdict: Verdict, note: string, sources: readonly string[] = []): Promise<PostStatus> {
  const who = await verifier(userId);
  const post = await db.post.findUnique({ where: { id: postId }, select: { id: true, authorId: true, removedAt: true } });
  if (!post || post.removedAt) throw new VerificationError("That post is no longer there.");
  if (post.authorId === userId) throw new VerificationError("Nobody labels their own post.");
  const words = note.replace(/\s+/g, " ").trim();
  if (words.length < NOTE_MIN) throw new VerificationError("Say what was checked and what it showed, in a sentence.");
  if (words.length > NOTE_MAX) throw new VerificationError(`Keep the note under ${NOTE_MAX} characters.`);
  const links = cleanSources(sources);
  const now = new Date();
  await db.$transaction([
    db.verification.updateMany({ where: { postId, withdrawnAt: null }, data: { withdrawnAt: now } }),
    db.verification.create({ data: { postId, verifierId: userId, kind: who.kind, verdict, note: words, sources: links } }),
  ]);
  const changed = await refreshPostStatus(postId);
  await notify({ userId: post.authorId, kind: "VERDICT", actorId: userId, postId, detail: STATUS_WORDS[verdict] });
  return changed?.after ?? verdict;
}

/** Takes back the decision standing on a post (it is kept, marked withdrawn); its label is worked out again. */
export async function withdraw(userId: string, postId: string): Promise<PostStatus | null> {
  await verifier(userId);
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true } });
  if (!post) throw new VerificationError("That post is no longer there.");
  await db.verification.updateMany({ where: { postId, withdrawnAt: null }, data: { withdrawnAt: new Date() } });
  const changed = await refreshPostStatus(postId);
  await notify({ userId: post.authorId, kind: "VERDICT", actorId: userId, postId, detail: "withdrawn" });
  return changed?.after ?? null;
}

/**
 * A label looked at again (one at a time for a post): its author appeals a Disputed or False one; anyone else signed in
 * may challenge a Verified, Disputed or False one (the owner, 12 November 2026: "a way for anyone to challenge a
 * label"). A verifier who made neither the decision nor the post decides, and the one who asked is told.
 */
export async function appeal(userId: string, postId: string, reason: string): Promise<string> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, status: true, removedAt: true } });
  if (!post || post.removedAt) throw new VerificationError("That post is no longer there.");
  if (post.authorId === userId) {
    if (post.status !== "DISPUTED" && post.status !== "FALSE") throw new VerificationError("Only a Disputed or False label can be appealed.");
  } else {
    if (post.status !== "VERIFIED" && post.status !== "DISPUTED" && post.status !== "FALSE") throw new VerificationError("Only a Verified, Disputed or False label can be challenged: add your evidence to its claims instead.");
    take("challenge", userId);
  }
  const words = reason.replace(/\s+/g, " ").trim();
  if (words.length < NOTE_MIN) throw new VerificationError("Say why the label is wrong, and what shows it.");
  if (words.length > REASON_MAX) throw new VerificationError(`Keep it under ${REASON_MAX} characters.`);
  if (await db.appeal.count({ where: { postId, status: "OPEN" } })) throw new VerificationError("This label is being looked at again already. You will see what is decided on the post.");
  const made = await db.appeal.create({ data: { postId, authorId: userId, reason: words }, select: { id: true } });
  return made.id;
}

/**
 * A verifier decides an appeal: upheld, with the label it should have now (a new decision, or none: the decision
 * standing is withdrawn and the evidence decides again), or rejected. The author is told either way.
 */
export async function decideAppeal(userId: string, appealId: string, upheld: boolean, note: string, verdict: Verdict | null = null): Promise<void> {
  await verifier(userId);
  const open = await db.appeal.findUnique({ where: { id: appealId }, select: { id: true, postId: true, authorId: true, status: true, post: { select: { authorId: true } } } });
  if (!open || open.status !== "OPEN") throw new VerificationError("That appeal has been decided already.");
  if (open.authorId === userId || open.post.authorId === userId) throw new VerificationError("Nobody decides an appeal about their own post, or their own challenge.");
  // (an appeal is looked at by someone else than whoever made the decision appealed)
  const standing = await db.verification.findFirst({ where: { postId: open.postId, withdrawnAt: null }, select: { verifierId: true } });
  if (standing?.verifierId === userId) throw new VerificationError("An appeal is decided by a verifier who did not make the decision appealed.");
  const words = note.replace(/\s+/g, " ").trim();
  if (words.length < NOTE_MIN) throw new VerificationError("Say why, in a sentence: the author reads it.");
  await db.appeal.update({ where: { id: appealId }, data: { status: upheld ? "UPHELD" : "REJECTED", decidedById: userId, decidedAt: new Date(), decisionNote: words.slice(0, NOTE_MAX) } });
  if (upheld) {
    if (verdict) await decide(userId, open.postId, verdict, words);
    else await db.verification.updateMany({ where: { postId: open.postId, withdrawnAt: null }, data: { withdrawnAt: new Date() } });
    // (kept in the label's history as a review upheld, with what the verifier said)
    await refreshPostStatus(open.postId, { note: words });
  }
  await notify({ userId: open.authorId, kind: "APPEAL_DECIDED", actorId: userId, postId: open.postId, detail: upheld ? "upheld" : "not upheld" });
}

/** What a verifier's queue shows: appeals waiting, then recent reports nobody has decided on, the most witnessed first. */
export async function verificationQueue(now = new Date()) {
  const [appeals, waiting] = await Promise.all([
    db.appeal.findMany({
      where: { status: "OPEN" },
      orderBy: { createdAt: "asc" },
      take: 50,
      select: { id: true, reason: true, createdAt: true, post: { select: { id: true, headline: true, body: true, status: true, anonymous: true, author: { select: { username: true } } } } },
    }),
    db.post.findMany({
      where: {
        parentId: null,
        removedAt: null,
        asking: false,
        OR: [{ stance: null }, { stance: { not: "OPINION" } }],
        status: { in: ["UNVERIFIED", "DISPUTED"] },
        createdAt: { gte: new Date(now.getTime() - 14 * 86_400_000) },
        verifications: { none: { withdrawnAt: null } },
      },
      orderBy: [{ seen: "desc" }, { createdAt: "desc" }],
      take: 60,
      select: {
        id: true,
        headline: true,
        body: true,
        status: true,
        createdAt: true,
        anonymous: true,
        placeShownAt: true,
        author: { select: { username: true } },
        location: { select: { name: true } },
        claims: { select: { status: true } },
        _count: { select: { votes: { where: { kind: "CORROBORATE" } } } },
      },
    }),
  ]);
  // (the most witnessed first: "I saw this too" puts a report before a verifier's eyes, but never decides its label)
  waiting.sort((a, b) => b._count.votes - a._count.votes);
  // (a verifier judges the report, not who made it: an anonymous one is by nobody in particular here too, and a place
  // still held back is not said; lib/posts/anonymous.ts)
  return hideWhoAndWhere({ appeals, waiting }, null, now);
}

/** A post's decisions, standing and withdrawn, newest first: shown under "Context" on the post. */
export function decisionsOn(postId: string) {
  return db.verification.findMany({
    where: { postId },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { id: true, verdict: true, note: true, sources: true, kind: true, createdAt: true, withdrawnAt: true, verifierId: true, verifier: { select: { username: true, displayName: true } } },
  });
}
