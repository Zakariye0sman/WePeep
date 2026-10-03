// Flags, and the only ways anything is taken down.
//
// Two kinds of flag:
//   - on a Breakdown: "this analysis is wrong". Public, with its reason and how it was resolved. If upheld, that
//     analysis is withdrawn (the claim's badge goes back to what its evidence alone gives) and a fresh one is queued.
//   - on a post: it breaks the baseline on /rules. There are four reasons a post can be removed -- illegal content,
//     doxxing, a credible threat, spam -- and no fifth. A post is never removed for the view it takes, and no reason
//     exists here that could be used for that.
import { z } from "zod";

import { refreshClaimAndPost } from "@/lib/claims/refresh";
import { FACTCHECK_JOB } from "@/lib/claims/changed";
import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs/queue";
import { notify } from "@/lib/notifications";

export const REMOVAL_REASONS = ["ILLEGAL_CONTENT", "DOXXING", "CREDIBLE_THREAT", "SPAM"] as const;
export type RemovalReason = (typeof REMOVAL_REASONS)[number];

export const REMOVAL_LABEL: Record<RemovalReason, string> = {
  ILLEGAL_CONTENT: "Illegal content",
  DOXXING: "Doxxing (publishing someone's private details)",
  CREDIBLE_THREAT: "A credible threat of violence",
  SPAM: "Spam",
};

export class FlagError extends Error {}

const reason = z.string().trim().min(10, "Say what is wrong, in a sentence or two.").max(1000);
const flagInput = z.union([
  z.object({ kind: z.literal("BREAKDOWN_WRONG"), factCheckId: z.string().min(1).max(64), reason }),
  z.object({ kind: z.enum(REMOVAL_REASONS), postId: z.string().min(1).max(64), reason }),
]);

/** Flags one person may raise in a day. */
const FLAGS_PER_DAY = 20;

export async function raiseFlag(userId: string, raw: unknown): Promise<{ id: string }> {
  const parsed = flagInput.safeParse(raw);
  if (!parsed.success) throw new FlagError(parsed.error.issues[0]?.message ?? "That flag could not be saved.");
  const input = parsed.data;
  const today = await db.flag.count({ where: { raisedById: userId, createdAt: { gt: new Date(Date.now() - 24 * 60 * 60 * 1000) } } });
  if (today >= FLAGS_PER_DAY) throw new FlagError("You have raised a lot of flags today. Please try again tomorrow.");

  if (input.kind === "BREAKDOWN_WRONG") {
    const check = await db.factCheck.findUnique({ where: { id: input.factCheckId }, select: { id: true } });
    if (!check) throw new FlagError("That analysis is no longer there.");
    const open = await db.flag.findFirst({ where: { raisedById: userId, factCheckId: input.factCheckId, status: "OPEN" }, select: { id: true } });
    if (open) throw new FlagError("You have already flagged this analysis. It is waiting to be looked at.");
    return db.flag.create({ data: { kind: input.kind, reason: input.reason, factCheckId: input.factCheckId, raisedById: userId }, select: { id: true } });
  }
  const post = await db.post.findUnique({ where: { id: input.postId }, select: { removedAt: true } });
  if (!post || post.removedAt) throw new FlagError("That post is no longer there.");
  const open = await db.flag.findFirst({ where: { raisedById: userId, postId: input.postId, status: "OPEN" }, select: { id: true } });
  if (open) throw new FlagError("You have already flagged this post. It is waiting to be looked at.");
  return db.flag.create({ data: { kind: input.kind, reason: input.reason, postId: input.postId, raisedById: userId }, select: { id: true } });
}

const resolveInput = z.object({
  flagId: z.string().min(1).max(64),
  upheld: z.boolean(),
  resolution: z.string().trim().min(10, "Say why, in a sentence or two: the resolution is public.").max(1000),
});

/** A moderator's decision on a flag. The decision and its reason are public. */
export async function resolveFlag(moderator: { id: string; role: string }, raw: unknown): Promise<void> {
  if (moderator.role !== "MODERATOR" && moderator.role !== "ADMIN") throw new FlagError("Only a moderator can resolve a flag.");
  const parsed = resolveInput.safeParse(raw);
  if (!parsed.success) throw new FlagError(parsed.error.issues[0]?.message ?? "That decision could not be saved.");
  const { flagId, upheld, resolution } = parsed.data;

  const flag = await db.flag.findUnique({
    where: { id: flagId },
    select: { status: true, kind: true, postId: true, factCheckId: true, raisedById: true, post: { select: { authorId: true } }, factCheck: { select: { claimId: true, supersededAt: true } } },
  });
  if (!flag || flag.status !== "OPEN") throw new FlagError("That flag has already been resolved.");

  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.flag.update({ where: { id: flagId }, data: { status: upheld ? "UPHELD" : "REJECTED", resolution, resolvedById: moderator.id, resolvedAt: now } });
    if (!upheld) return;
    if (flag.kind === "BREAKDOWN_WRONG") {
      if (flag.factCheckId && flag.factCheck && !flag.factCheck.supersededAt) await tx.factCheck.update({ where: { id: flag.factCheckId }, data: { supersededAt: now } });
    } else if (flag.postId) {
      // (the removal reason is the flag's kind: one of the four on /rules, by construction)
      await tx.post.update({ where: { id: flag.postId }, data: { removedAt: now, removalReason: flag.kind as RemovalReason, removalNote: resolution, removedById: moderator.id } });
    }
  });

  await notify({ userId: flag.raisedById, kind: "FLAG_DECIDED", actorId: moderator.id, postId: flag.postId, claimId: flag.factCheck?.claimId, detail: `${upheld ? "Upheld" : "Not upheld"}: ${resolution}` });
  if (upheld && flag.post) await notify({ userId: flag.post.authorId, kind: "POST_REMOVED", actorId: moderator.id, postId: flag.postId, detail: resolution });

  if (upheld && flag.kind === "BREAKDOWN_WRONG" && flag.factCheck && !flag.factCheck.supersededAt) {
    // the badge goes back to the evidence's own, and the claim is analysed afresh
    await refreshClaimAndPost(flag.factCheck.claimId);
    await enqueue(FACTCHECK_JOB, { claimId: flag.factCheck.claimId }, { dedupeKey: `${flag.factCheck.claimId}:after-flag:${flagId}` });
  }
}
