// Keeping a claim's badge and its post's visibility in step with what is attached.
//
// Called whenever evidence or counter-evidence is added to a claim, a helpful-evidence vote changes, or a fact-check
// finishes. The rules themselves are pure (lib/claims/status.ts, lib/posts/ranking.ts); this file only reads the rows, applies
// them and stores the result.
import { createHash } from "node:crypto";

import { db } from "@/lib/db";
import { refreshPostStatus } from "@/lib/posts/status";
import { deriveStatus, type AttachedEvidence, type EvidenceType, type FactCheckRating } from "@/lib/claims/status";
import { RANKING_VERSION, postScore, type RankedClaim } from "@/lib/posts/ranking";

/** Bumped when the fact-check's instructions or answer shape change, so stored analyses are redone. */
export const FACTCHECK_PROMPT_VERSION = 1;

const evidenceSelect = {
  id: true,
  type: true,
  url: true,
  title: true,
  mediaId: true,
  linkedPostId: true,
  sourceId: true,
  submittedById: true,
  source: { select: { id: true, name: true, kind: true, groupId: true, group: { select: { id: true, name: true, kind: true } } } },
} as const;

export async function loadClaim(claimId: string) {
  return db.claim.findUnique({
    where: { id: claimId },
    include: {
      post: { select: { id: true, body: true, headline: true, type: true, authorId: true, createdAt: true, eventAt: true } },
      evidence: { select: { ...evidenceSelect, note: true, createdAt: true, _count: { select: { votes: true } } }, orderBy: { createdAt: "asc" } },
      counterEvidence: { select: { ...evidenceSelect, explanation: true, createdAt: true, _count: { select: { votes: true } } }, orderBy: { createdAt: "asc" } },
      factChecks: { where: { supersededAt: null }, orderBy: { version: "desc" }, take: 1 },
    },
  });
}

export type LoadedClaim = NonNullable<Awaited<ReturnType<typeof loadClaim>>>;

const attached = (item: { id: string; type: string; sourceId: string | null; submittedById: string; source: { groupId: string | null } | null }): AttachedEvidence => ({
  id: item.id,
  type: item.type as EvidenceType,
  sourceId: item.sourceId,
  sourceGroupId: item.source?.groupId ?? null,
  submittedById: item.submittedById,
});

/**
 * A fingerprint of exactly what a fact-check would look at: the claim's words and everything attached to it. Two runs
 * with the same fingerprint would be the same analysis, so the second is not run; anything added changes it.
 */
export function inputHash(claim: LoadedClaim): string {
  const canonical = {
    v: FACTCHECK_PROMPT_VERSION,
    text: claim.text,
    evidence: claim.evidence.map((e) => [e.id, e.type, e.url, e.title, e.note, e.mediaId, e.linkedPostId, e.sourceId, e.source?.groupId ?? null]).sort(),
    counter: claim.counterEvidence.map((e) => [e.id, e.type, e.url, e.title, e.explanation, e.mediaId, e.linkedPostId, e.sourceId, e.source?.groupId ?? null]).sort(),
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

/**
 * Recomputes one claim's badge. A fact-check's rating is used only if it was made on exactly the evidence attached
 * now; an older one is ignored until the new analysis arrives. Returns the claim's current fingerprint.
 */
export async function refreshClaim(claimId: string): Promise<{ postId: string; hash: string; status: string } | null> {
  const claim = await loadClaim(claimId);
  if (!claim) return null;
  const hash = inputHash(claim);
  const current = claim.factChecks[0];
  const result = deriveStatus({
    evidence: claim.evidence.map(attached),
    counterEvidence: claim.counterEvidence.map(attached),
    factCheckRating: current && current.inputHash === hash ? (current.rating as FactCheckRating) : null,
  });
  await db.claim.update({ where: { id: claimId }, data: { status: result.status, statusReason: result.reason, independentSourceCount: result.supporting } });
  return { postId: claim.postId, hash, status: result.status };
}

/** Recomputes a post's visibility from its claims. Engagement is not read: the query below does not select it. */
export async function refreshPostScore(postId: string): Promise<number | null> {
  const post = await db.post.findUnique({
    where: { id: postId },
    select: {
      id: true,
      claims: {
        select: {
          status: true,
          evidence: {
            select: {
              id: true,
              type: true,
              sourceId: true,
              submittedById: true,
              source: { select: { groupId: true } },
              _count: { select: { votes: { where: { kind: "HELPFUL_EVIDENCE" } } } },
            },
          },
        },
      },
    },
  });
  if (!post) return null;
  const claims: RankedClaim[] = post.claims.map((claim) => ({
    status: claim.status,
    evidence: claim.evidence.map((item) => ({ ...attached(item), helpfulVotes: item._count.votes })),
  }));
  const score = postScore(claims);
  await db.post.update({ where: { id: postId }, data: { visibilityScore: score, rankingVersion: RANKING_VERSION, rankedAt: new Date() } });
  // (and its label, which follows its claims' badges: lib/posts/status.ts)
  await refreshPostStatus(postId);
  return score;
}

/** After anything about a claim changed: its badge, then its post's score. */
export async function refreshClaimAndPost(claimId: string): Promise<{ postId: string; hash: string; status: string } | null> {
  const refreshed = await refreshClaim(claimId);
  if (refreshed) await refreshPostScore(refreshed.postId);
  return refreshed;
}
