// An author changing or deleting their own post.
//
// Editing: the headline and the text can be changed at any time, and every earlier wording is kept and can be read by
// anyone (PostRevision), so an edit never quietly rewrites what people answered. A marked claim stays marked if its
// sentence is still in the text, word for word. A claim that other people have attached evidence to, or challenged,
// must stay: its sentence cannot be edited away. A claim only the author has backed can be dropped by editing it out.
//
// Deleting: a post with replies leaves its place in the thread ("deleted by its author"), so the discussion under it
// still makes sense; its words, claims, files and links are removed. A post without replies is removed entirely. Either
// way, evidence elsewhere that cited it is removed too, and the claims it supported are rated again.
import { z } from "zod";

import { claimChanged } from "@/lib/claims/changed";
import { refreshPostScore } from "@/lib/claims/refresh";
import { db } from "@/lib/db";
import { logTeam, mayEditFor } from "@/lib/accounts/teams";
import { tellWhoShared } from "@/lib/posts/corrections";
import { PostError } from "@/lib/posts/create";
import { LIMITS } from "@/lib/posts/input";
import { recountThread } from "@/lib/posts/threads";
import { getStorage } from "@/lib/storage";
import { queueLanguage } from "@/lib/posts/translation";

/** The most a correction's note says. */
export const CORRECTION_NOTE_MAX = 200;

const editInput = z
  .object({
    headline: z.string().trim().max(LIMITS.headline).optional().transform((value) => value || null),
    body: z.string().trim().min(1, "Write something first.").max(LIMITS.body),
    /** The change is a correction (the owner's spec): the post says "Corrected", and the people who saw it are told. */
    correction: z.boolean().optional(),
    /** What was corrected, in a line (needed with a correction). */
    note: z.string().trim().max(CORRECTION_NOTE_MAX).optional(),
  })
  .refine((edit) => !edit.correction || (edit.note ?? "").length >= 5, { message: "Say what you corrected, in a line.", path: ["note"] });

/** Where `text` sits in `body`: the occurrence nearest to where it used to be, or -1. */
function relocate(body: string, text: string, near: number): number {
  let best = -1;
  for (let at = body.indexOf(text); at >= 0; at = body.indexOf(text, at + 1)) {
    if (best < 0 || Math.abs(at - near) < Math.abs(best - near)) best = at;
  }
  return best;
}

export async function editPost(userId: string, postId: string, raw: unknown): Promise<{ id: string; rootId: string; droppedClaims: number }> {
  const parsed = editInput.safeParse(raw);
  if (!parsed.success) throw new PostError(parsed.error.issues[0]?.message ?? "That edit could not be saved.", String(parsed.error.issues[0]?.path[0] ?? ""));
  const { headline, body, correction = false, note } = parsed.data;

  const post = await db.post.findUnique({
    where: { id: postId },
    select: {
      id: true,
      type: true,
      authorId: true,
      anonymous: true,
      parentId: true,
      rootId: true,
      headline: true,
      body: true,
      removedAt: true,
      claims: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          text: true,
          startOffset: true,
          endOffset: true,
          _count: { select: { challenges: true } },
          evidence: { select: { submittedById: true } },
          counterEvidence: { select: { submittedById: true } },
        },
      },
    },
  });
  if (!post || post.removedAt) throw new PostError("That post is no longer there.");
  // (or an editor on the team of the outlet that posted it: lib/accounts/teams.ts)
  const forOutlet = post.authorId !== userId;
  if (forOutlet && !(await mayEditFor(userId, post))) throw new PostError("Only the person who wrote a post can edit it.");
  if (!post.parentId && (post.type === "REPORT" || post.type === "LOCAL_ISSUE") && !headline) throw new PostError("Give it a headline.", "headline");
  if (headline === post.headline && body === post.body) return { id: post.id, rootId: post.rootId ?? post.id, droppedClaims: 0 };

  // where each claim's sentence now sits; which claims go
  const kept: { id: string; start: number; end: number }[] = [];
  const dropped: string[] = [];
  for (const claim of post.claims) {
    const at = relocate(body, claim.text, claim.startOffset);
    if (at >= 0) {
      kept.push({ id: claim.id, start: at, end: at + claim.text.length });
      continue;
    }
    const othersInvolved = claim._count.challenges > 0 || [...claim.evidence, ...claim.counterEvidence].some((item) => item.submittedById !== userId);
    if (othersInvolved) {
      throw new PostError(`This sentence has evidence or a challenge from other people, so it has to stay exactly as it is: “${claim.text}”. You can change the text around it.`, "body");
    }
    dropped.push(claim.id);
  }
  kept.sort((a, b) => a.start - b.start);
  for (let index = 1; index < kept.length; index += 1) {
    if (kept[index].start < kept[index - 1].end) throw new PostError("Two of your claims would overlap in the new text. Keep each marked sentence separate.", "body");
  }

  await db.$transaction(async (tx) => {
    await tx.postRevision.create({ data: { postId, headline: post.headline, body: post.body, correction, note: correction ? note ?? null : null } });
    if (dropped.length) await tx.claim.deleteMany({ where: { id: { in: dropped } } });
    // (positions are moved out of the way first: each claim's position is unique within its post)
    for (const [index, claim] of kept.entries()) await tx.claim.update({ where: { id: claim.id }, data: { position: 10_000 + index } });
    for (const [index, claim] of kept.entries()) await tx.claim.update({ where: { id: claim.id }, data: { position: index, startOffset: claim.start, endOffset: claim.end } });
    // (its translations were of the old words, and its language is told again)
    await tx.postTranslation.deleteMany({ where: { postId } });
    // (a correction: its cards and its page say "Corrected", lib/posts/status.ts)
    await tx.post.update({ where: { id: postId }, data: { headline, body, editedAt: new Date(), language: null, ...(correction ? { correctedAt: new Date() } : {}) } });
  });
  await refreshPostScore(postId);
  await queueLanguage(postId);
  // (a correction: everyone who shared it is told what was corrected, and the phones that watched it tell their people:
  // lib/posts/corrections.ts)
  if (correction) await tellWhoShared(postId, `corrected: ${note}`);
  if (forOutlet) await logTeam(post.authorId, userId, "EDITED", post.id);
  return { id: post.id, rootId: post.rootId ?? post.id, droppedClaims: dropped.length };
}

/** Takes out evidence that cited a post that is no longer there, and rates the claims it was attached to again. */
async function removeEvidenceCiting(postId: string): Promise<void> {
  const [supporting, countering] = await Promise.all([
    db.evidence.findMany({ where: { linkedPostId: postId }, select: { id: true, claimId: true } }),
    db.counterEvidence.findMany({ where: { linkedPostId: postId }, select: { id: true, claimId: true } }),
  ]);
  if (supporting.length) await db.evidence.deleteMany({ where: { id: { in: supporting.map((row) => row.id) } } });
  if (countering.length) await db.counterEvidence.deleteMany({ where: { id: { in: countering.map((row) => row.id) } } });
  for (const claimId of new Set([...supporting, ...countering].map((row) => row.claimId))) await claimChanged(claimId);
}

export async function deletePost(userId: string, postId: string): Promise<{ rootId: string | null }> {
  const post = await db.post.findUnique({
    where: { id: postId },
    select: { id: true, authorId: true, rootId: true, removedAt: true, _count: { select: { replies: true } }, media: { select: { storageKey: true } } },
  });
  if (!post || post.removedAt) throw new PostError("That post is no longer there.");
  if (post.authorId !== userId) throw new PostError("Only the person who wrote a post can delete it.");

  await removeEvidenceCiting(postId);
  if (post._count.replies > 0) {
    // its place in the thread stays, empty, so the replies under it still make sense
    await db.$transaction([
      db.claim.deleteMany({ where: { postId } }),
      db.mediaAsset.deleteMany({ where: { postId } }),
      db.postLink.deleteMany({ where: { postId } }),
      db.postRevision.deleteMany({ where: { postId } }),
      db.notification.deleteMany({ where: { postId } }),
      db.post.update({
        where: { id: postId },
        data: { headline: null, body: "", removedAt: new Date(), removedById: userId, removalReason: null, removalNote: null, challengesClaimId: null, preciseLatitude: null, preciseLongitude: null, preciseLabel: null, preciseLocationOptIn: false },
      }),
    ]);
  } else {
    await db.post.delete({ where: { id: postId } });
  }
  if (post.rootId) await recountThread(post.rootId);   // (it may have been part of a thread: lib/posts/threads.ts)
  for (const file of post.media) {
    try {
      await getStorage().delete(file.storageKey);
    } catch (error) {
      console.error("a deleted post's file could not be removed from storage", file.storageKey, error);
    }
  }
  return { rootId: post.rootId };
}

/** The earlier wordings of a post, the most recent first. */
/**
 * Says a post shows injury, violence or death, or that it does not: its pictures and videos are then covered until the
 * reader chooses to see them. Its author may, and so may a moderator (who can cover what they would otherwise take
 * down). Gives back what it is now.
 */
export async function setSensitive(userId: string, postId: string, sensitive: boolean): Promise<boolean> {
  const [post, person] = await Promise.all([
    db.post.findUnique({ where: { id: postId }, select: { authorId: true, removedAt: true } }),
    db.user.findUnique({ where: { id: userId }, select: { role: true } }),
  ]);
  if (!post || post.removedAt) throw new PostError("That post is no longer there.");
  if (post.authorId !== userId && person?.role !== "MODERATOR" && person?.role !== "ADMIN") throw new PostError("Only its author or a moderator can say that.");
  await db.post.update({ where: { id: postId }, data: { sensitive } });
  return sensitive;
}

/** Says a post's pictures or videos were made or changed with AI, or takes that back: its author, or a moderator. */
export async function setAiMade(userId: string, postId: string, aiMade: boolean): Promise<boolean> {
  const [post, person] = await Promise.all([
    db.post.findUnique({ where: { id: postId }, select: { authorId: true, removedAt: true } }),
    db.user.findUnique({ where: { id: userId }, select: { role: true } }),
  ]);
  if (!post || post.removedAt) throw new PostError("That post is no longer there.");
  if (post.authorId !== userId && person?.role !== "MODERATOR" && person?.role !== "ADMIN") throw new PostError("Only its author or a moderator can say that.");
  await db.post.update({ where: { id: postId }, data: { aiMade } });
  return aiMade;
}

export async function revisionsOf(postId: string) {
  return db.postRevision.findMany({ where: { postId }, orderBy: { replacedAt: "desc" }, select: { id: true, headline: true, body: true, replacedAt: true } });
}

/**
 * What its pictures and videos show, said for people who cannot see them (the owner's spec, 29 October 2026: "Alt text
 * for photos"): its author can write or change it at any time after posting. A description is not the post's words,
 * so changing one is not an edit of the post (it keeps no earlier wording, and the post does not say "Edited").
 * `texts`: by file; an empty one takes the description away. Returns how many changed.
 */
export async function describeFiles(userId: string, postId: string, texts: Record<string, string>): Promise<number> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, anonymous: true, removedAt: true, media: { select: { id: true, kind: true, altText: true } } } });
  if (!post || post.removedAt) throw new PostError("That post is no longer there.");
  if (post.authorId !== userId && !(await mayEditFor(userId, post))) throw new PostError("Only the person who posted it can describe its pictures.");
  let changed = 0;
  for (const file of post.media) {
    if (!(file.id in texts) || (file.kind !== "IMAGE" && file.kind !== "VIDEO")) continue;
    const said = texts[file.id].replace(/\s+/g, " ").trim().slice(0, LIMITS.altText) || null;
    if (said === file.altText) continue;
    await db.mediaAsset.update({ where: { id: file.id }, data: { altText: said } });
    changed += 1;
  }
  return changed;
}
