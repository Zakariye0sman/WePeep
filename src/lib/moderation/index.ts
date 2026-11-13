// Flags, and the only ways anything is taken down (or put back up).
//
// Two kinds of flag:
//   - on a Breakdown: "this analysis is wrong". Public, with its reason and how it was resolved. If upheld, that
//     analysis is withdrawn (the claim's badge goes back to what its evidence alone gives) and a fresh one is queued.
//   - on a post: it breaks the baseline on /rules. There are four reasons a post can be removed -- illegal content,
//     doxxing, a credible threat, spam -- and no fifth. A post is never removed for the view it takes, and no reason
//     exists here that could be used for that.
//   - on a post: it is false or misleading (MISLEADING; 22 October 2026). Never a reason to remove it: its claims are
//     checked again at once, and a moderator who upholds the report writes context, which is shown with the post
//     (Post.contextNote) and tells its author.
// A moderator can also take a post down that nobody flagged (the admin portal, admin/), for the same four reasons:
// it goes on the record as a flag raised and upheld by that moderator. And a post taken down by mistake can be put
// back up, with the reason added to the moderators' record (the public list shows only what is down now).
import { CHILD_SAFETY_NOTE, keepForChildSafety } from "@/lib/safety/child-safety";
import { z } from "zod";

import { refreshClaimAndPost } from "@/lib/claims/refresh";
import { FACTCHECK_JOB } from "@/lib/claims/changed";
import { db } from "@/lib/db";
import { byOwnChoice } from "@/lib/posts/hidden";
import { enqueue } from "@/lib/jobs/queue";
import { notify } from "@/lib/notifications";
import { refreshPostStatus } from "@/lib/posts/status";
import { recountThreadOf } from "@/lib/posts/threads";
import { MISLEADING, REMOVAL_LABEL, REMOVAL_REASONS, type RemovalReason } from "@/lib/moderation/removal-reasons";
import { getStorage } from "@/lib/storage";

export { REMOVAL_LABEL, REMOVAL_REASONS, type RemovalReason };

export class FlagError extends Error {}

const reason = z.string().trim().min(10, "Say what is wrong, in a sentence or two.").max(1000);
const flagInput = z.union([
  z.object({ kind: z.literal("BREAKDOWN_WRONG"), factCheckId: z.string().min(1).max(64), reason }),
  z.object({ kind: z.enum([...REMOVAL_REASONS, MISLEADING]), postId: z.string().min(1).max(64), reason }),
  // (a private message, reported by someone in its conversation: only then can a moderator read it, and only it)
  z.object({ kind: z.enum(REMOVAL_REASONS), messageId: z.string().min(1).max(64), reason }),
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
  if ("messageId" in input) {
    const message = await db.message.findUnique({ where: { id: input.messageId }, select: { senderId: true, removedAt: true, conversation: { select: { members: { select: { userId: true } } } } } });
    if (!message || message.removedAt || !message.conversation.members.some((member) => member.userId === userId)) throw new FlagError("That message is no longer there.");
    if (message.senderId === userId) throw new FlagError("That is your own message: you can delete it instead.");
    const open = await db.flag.findFirst({ where: { raisedById: userId, messageId: input.messageId, status: "OPEN" }, select: { id: true } });
    if (open) throw new FlagError("You have already reported this message. It is waiting to be looked at.");
    return db.flag.create({ data: { kind: input.kind, reason: input.reason, messageId: input.messageId, raisedById: userId }, select: { id: true } });
  }
  const post = await db.post.findUnique({ where: { id: input.postId }, select: { removedAt: true } });
  if (!post || post.removedAt) throw new FlagError("That post is no longer there.");
  const open = await db.flag.findFirst({ where: { raisedById: userId, postId: input.postId, status: "OPEN" }, select: { id: true } });
  if (open) throw new FlagError("You have already flagged this post. It is waiting to be looked at.");
  const flag = await db.flag.create({ data: { kind: input.kind, reason: input.reason, postId: input.postId, raisedById: userId }, select: { id: true } });
  if (input.kind === MISLEADING) {
    // (said to be false or misleading: each of its claims is analysed afresh, whatever a moderator then decides)
    const claims = await db.claim.findMany({ where: { postId: input.postId }, select: { id: true } });
    for (const claim of claims) await enqueue(FACTCHECK_JOB, { claimId: claim.id }, { dedupeKey: `${claim.id}:misleading:${flag.id}` });
  }
  return flag;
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
    select: {
      status: true,
      kind: true,
      postId: true,
      factCheckId: true,
      messageId: true,
      raisedById: true,
      post: { select: { authorId: true } },
      message: { select: { media: { select: { id: true, storageKey: true } } } },
      factCheck: { select: { claimId: true, supersededAt: true } },
    },
  });
  if (!flag || flag.status !== "OPEN") throw new FlagError("That flag has already been resolved.");

  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.flag.update({ where: { id: flagId }, data: { status: upheld ? "UPHELD" : "REJECTED", resolution, resolvedById: moderator.id, resolvedAt: now } });
    if (!upheld) return;
    if (flag.kind === "BREAKDOWN_WRONG") {
      if (flag.factCheckId && flag.factCheck && !flag.factCheck.supersededAt) await tx.factCheck.update({ where: { id: flag.factCheckId }, data: { supersededAt: now } });
    } else if (flag.messageId) {
      // the message's content goes; its place in the conversation says a moderator removed it
      await tx.message.update({ where: { id: flag.messageId }, data: { removedAt: now, body: "", sharedUrl: null, sharedTitle: null, sharedSource: null, sharedPostId: null, mediaId: null, latitude: null, longitude: null, placeLabel: null } });
      await tx.poll.deleteMany({ where: { messageId: flag.messageId } });   // (a poll's answers, and who chose them)
    } else if (flag.postId && flag.kind === MISLEADING) {
      // (false or misleading: never taken down; the moderator's reason is the context shown with it)
      await tx.post.update({ where: { id: flag.postId }, data: { contextNote: resolution, contextAt: now } });
    } else if (flag.postId) {
      // (the removal reason is the flag's kind: one of the four on /rules, by construction)
      await tx.post.update({ where: { id: flag.postId }, data: { removedAt: now, removalReason: flag.kind as RemovalReason, removalNote: resolution, removedById: moderator.id } });
    }
  });
  const misleading = flag.kind === MISLEADING;
  if (upheld && flag.postId && !misleading) await recountThreadOf(flag.postId);   // (a part of a thread: lib/posts/threads.ts)
  // (context added: the post is Disputed now, and the people who saw or shared it are told: lib/posts/status.ts)
  if (upheld && flag.postId && misleading) await refreshPostStatus(flag.postId);

  if (upheld && flag.message?.media) {
    await db.mediaAsset.delete({ where: { id: flag.message.media.id } }).catch(() => undefined);
    await getStorage().delete(flag.message.media.storageKey).catch(() => undefined);
  }
  await notify({ userId: flag.raisedById, kind: "FLAG_DECIDED", actorId: moderator.id, postId: flag.postId, claimId: flag.factCheck?.claimId, detail: `${upheld ? "Upheld" : "Not upheld"}: ${resolution}` });
  if (upheld && flag.post) await notify({ userId: flag.post.authorId, kind: misleading ? "CONTEXT_ADDED" : "POST_REMOVED", actorId: moderator.id, postId: flag.postId, detail: resolution });

  if (upheld && flag.kind === "BREAKDOWN_WRONG" && flag.factCheck && !flag.factCheck.supersededAt) {
    // the badge goes back to the evidence's own, and the claim is analysed afresh
    await refreshClaimAndPost(flag.factCheck.claimId);
    await enqueue(FACTCHECK_JOB, { claimId: flag.factCheck.claimId }, { dedupeKey: `${flag.factCheck.claimId}:after-flag:${flagId}` });
  }
}

const takeDownInput = z.object({
  postId: z.string().min(1).max(64),
  kind: z.enum(REMOVAL_REASONS),
  resolution: z.string().trim().min(10, "Say why, in a sentence or two: the decision is public.").max(1000),
});

/**
 * A moderator takes down a post nobody has flagged (or that was reported some other way), for one of the four reasons,
 * with a public reason. It is on the record like any other decision: a flag raised and upheld by that moderator. Flags
 * already open on the post are decided with it, and the people who raised them are told; so is the post's author.
 */
export async function takeDown(moderator: { id: string; role: string }, raw: unknown): Promise<void> {
  if (moderator.role !== "MODERATOR" && moderator.role !== "ADMIN") throw new FlagError("Only a moderator can take a post down.");
  const parsed = takeDownInput.safeParse(raw);
  if (!parsed.success) throw new FlagError(parsed.error.issues[0]?.message ?? "That decision could not be saved.");
  const { postId, kind, resolution } = parsed.data;
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, removedAt: true } });
  if (!post || post.removedAt) throw new FlagError("That post is no longer there.");
  const open = await db.flag.findMany({ where: { postId, status: "OPEN" }, select: { id: true, raisedById: true } });

  const now = new Date();
  // (child safety: the files kept and the report waiting, in the same step; and nothing said in public but that it was
  // taken down for it: lib/safety/child-safety.ts)
  const childSafety = kind === "CHILD_SAFETY";
  const said = childSafety ? CHILD_SAFETY_NOTE : resolution;
  await db.$transaction(async (tx) => {
    await tx.flag.create({ data: { kind, reason: said, postId, raisedById: moderator.id, status: "UPHELD", resolution: said, resolvedById: moderator.id, resolvedAt: now } });
    if (open.length > 0) await tx.flag.updateMany({ where: { id: { in: open.map((flag) => flag.id) } }, data: { status: "UPHELD", resolution: said, resolvedById: moderator.id, resolvedAt: now } });
    await tx.post.update({ where: { id: postId }, data: { removedAt: now, removalReason: kind, removalNote: said, removedById: moderator.id } });
    if (childSafety) await keepForChildSafety(tx, postId, moderator.id, now);
  });
  await recountThreadOf(postId);
  for (const flag of open) await notify({ userId: flag.raisedById, kind: "FLAG_DECIDED", actorId: moderator.id, postId, detail: `Upheld: ${said}` });
  await notify({ userId: post.authorId, kind: "POST_REMOVED", actorId: moderator.id, postId, detail: said });
}

const restoreInput = z.object({
  postId: z.string().min(1).max(64),
  resolution: z.string().trim().min(10, "Say why, in a sentence or two: its author is told.").max(1000),
});

/**
 * Puts back up a post a moderator took down (a mistake, or a second look). Only a post taken down: one its author
 * deleted stays deleted. Each decision that took it down is marked as reversed, with the reason; the post leaves the
 * public list of posts taken down (/flags), and its author is told.
 */
export async function restorePost(moderator: { id: string; role: string }, raw: unknown): Promise<void> {
  if (moderator.role !== "MODERATOR" && moderator.role !== "ADMIN") throw new FlagError("Only a moderator can put a post back up.");
  const parsed = restoreInput.safeParse(raw);
  if (!parsed.success) throw new FlagError(parsed.error.issues[0]?.message ?? "That could not be saved.");
  const { postId, resolution } = parsed.data;
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, removedAt: true, removalReason: true } });
  if (!post || !post.removedAt || !post.removalReason || byOwnChoice(post.removalReason)) throw new FlagError("That post was not taken down by a moderator.");
  if (post.removalReason === "CHILD_SAFETY") throw new FlagError("A post taken down for child safety is never put back up.");
  const upheld = await db.flag.findMany({ where: { postId, status: "UPHELD" }, select: { id: true, resolution: true } });

  const day = new Date().toISOString().slice(0, 10);
  await db.$transaction(async (tx) => {
    for (const flag of upheld) {
      await tx.flag.update({ where: { id: flag.id }, data: { status: "REJECTED", resolution: `${flag.resolution ?? ""} (Reversed on ${day}: ${resolution})`.trim() } });
    }
    await tx.post.update({ where: { id: postId }, data: { removedAt: null, removalReason: null, removalNote: null, removedById: null } });
  });
  await recountThreadOf(postId);
  await notify({ userId: post.authorId, kind: "POST_RESTORED", actorId: moderator.id, postId, detail: resolution });
}
