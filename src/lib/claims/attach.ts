// Attaching evidence to a claim after it was posted. Anyone signed in may add evidence FOR a claim or AGAINST it: a
// claim's standing is what its evidence shows, whoever found the evidence. The badge is refreshed at once and a new
// analysis is queued.
import { z } from "zod";

import { claimChanged } from "@/lib/claims/changed";
import { db } from "@/lib/db";
import { notify } from "@/lib/notifications";
import { PostError } from "@/lib/posts/create";
import { evidenceInput, LIMITS } from "@/lib/posts/input";
import { sourceForReporter, sourceForUrl } from "@/lib/claims/sources";

const attachInput = z.object({
  claimId: z.string().min(1).max(64),
  side: z.enum(["supporting", "countering"]),
  evidence: evidenceInput,
});

export async function attachEvidence(userId: string, raw: unknown): Promise<{ postId: string; status: string }> {
  const parsed = attachInput.safeParse(raw);
  if (!parsed.success) throw new PostError(parsed.error.issues[0]?.message ?? "That evidence could not be saved.", "evidence");
  const { claimId, side, evidence } = parsed.data;
  if (side === "countering" && !evidence.note) throw new PostError("Say what it shows and why that contradicts the claim.", "note");

  await db.$transaction(async (tx) => {
    const claim = await tx.claim.findUnique({
      where: { id: claimId },
      select: { post: { select: { removedAt: true } }, _count: { select: { evidence: true, counterEvidence: true } } },
    });
    if (!claim || claim.post.removedAt) throw new PostError("That claim is no longer there.", "claimId");
    if ((side === "supporting" ? claim._count.evidence : claim._count.counterEvidence) >= LIMITS.evidencePerClaim * 4) {
      throw new PostError("This claim already has as much evidence attached as it can hold.", "evidence");
    }

    let where: { url: string | null; mediaId: string | null; linkedPostId: string | null; sourceId: string | null };
    if (evidence.url) {
      where = { url: evidence.url, mediaId: null, linkedPostId: null, sourceId: await sourceForUrl(tx, evidence.url, evidence.type) };
    } else if (evidence.mediaId) {
      const media = await tx.mediaAsset.findUnique({ where: { id: evidence.mediaId }, select: { uploaderId: true, status: true } });
      if (!media || media.uploaderId !== userId || media.status !== "READY") throw new PostError("The attached file is not available. Upload it again.", "evidence");
      where = { url: null, mediaId: evidence.mediaId, linkedPostId: null, sourceId: await sourceForReporter(tx, userId) };
    } else {
      const linked = await tx.post.findUnique({ where: { id: evidence.linkedPostId! }, select: { authorId: true, removedAt: true } });
      if (!linked || linked.removedAt) throw new PostError("The post cited as evidence could not be found.", "evidence");
      where = { url: null, mediaId: null, linkedPostId: evidence.linkedPostId!, sourceId: await sourceForReporter(tx, linked.authorId) };
    }

    // (the same link, file or post is not attached to one side of a claim twice)
    const same = { claimId, url: where.url, mediaId: where.mediaId, linkedPostId: where.linkedPostId };
    const already = side === "supporting" ? await tx.evidence.findFirst({ where: same, select: { id: true } }) : await tx.counterEvidence.findFirst({ where: same, select: { id: true } });
    if (already) throw new PostError("That is already attached to this claim.", "evidence");

    if (side === "supporting") {
      await tx.evidence.create({ data: { claimId, type: evidence.type, title: evidence.title ?? null, note: evidence.note ?? null, submittedById: userId, ...where } });
    } else {
      await tx.counterEvidence.create({ data: { claimId, type: evidence.type, title: evidence.title ?? null, explanation: evidence.note!, submittedById: userId, ...where } });
    }
  });

  const changed = await claimChanged(claimId);
  if (!changed) throw new PostError("That claim is no longer there.", "claimId");
  const claim = await db.claim.findUnique({ where: { id: claimId }, select: { text: true, postId: true, post: { select: { authorId: true } } } });
  if (claim) {
    await notify({ userId: claim.post.authorId, kind: side === "supporting" ? "EVIDENCE_FOR" : "EVIDENCE_AGAINST", actorId: userId, postId: claim.postId, claimId, detail: claim.text });
  }
  return changed;
}
