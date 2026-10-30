// How widely a post is shown.
//
// Reach is earned by evidence, not engagement. A post's score comes from its claims only: what status each has, and
// how strong the evidence behind it is. Likes, replies, shares and views are not inputs to anything in this file --
// there is no parameter to pass them in. "Helpful evidence" votes may nudge the weight of one piece of evidence within
// a small fixed range; they cannot lift an unsupported claim.
//
// Every number is a named constant so it can be read, argued with and changed in one place (and RANKING_VERSION
// raised, so stored scores are recomputed). docs/features/posts.md ("How posts are ranked") explains the formula in plain words.
//
// Pure functions: no database, no clock (the time is passed in).

import { clusterByIndependence, type EvidenceOrigin } from "@/lib/claims/independence";
import type { ClaimStatus, EvidenceType } from "@/lib/claims/status";

export const RANKING_VERSION = 1;

/** How much a claim's status counts. */
export const STATUS_WEIGHT: Record<ClaimStatus, number> = {
  CORROBORATED: 1,
  SUPPORTED: 0.75,
  DISPUTED: 0.4,
  UNSUPPORTED: 0.1,
  CONTRADICTED: 0,
};

/** How much one independent source counts, by the best kind of evidence it gave. */
export const EVIDENCE_TYPE_WEIGHT: Record<EvidenceType, number> = {
  PRIMARY_DOCUMENT: 1,
  OFFICIAL_RECORD: 0.9,
  FOOTAGE: 0.8,
  DATA: 0.8,
  NEWS_ARTICLE: 0.6,
  OPINION: 0.1,
};

/** No single source settles a claim by itself: the most one source can contribute. */
export const MAX_SOURCE_WEIGHT = 0.95;
/** "Helpful evidence" votes multiply a piece of evidence's weight by at most this. */
export const MAX_HELPFUL_BOOST = 1.15;
/** How much of a claim's score its status gives by itself, before evidence strength. */
export const STATUS_FLOOR = 0.4;
/** A post with no marked claims: it is not hidden, and it is not boosted. */
export const NO_CLAIMS_SCORE = 0.05;
/** Below this a post is not carried into the wide feeds (it stays on its author's profile, in its thread and in the
 *  Following feed). */
export const WIDE_FEED_THRESHOLD = 0.3;
/** Breaking: a report loses half its recency every this many hours. */
export const BREAKING_HALF_LIFE_HOURS = 6;
/** Breaking: the share of a brand-new report's place that recency gives even with no evidence at all. */
export const BREAKING_RECENCY_FLOOR = 0.35;
/** A place's own page moves more slowly than Breaking: a local report loses half its recency every this many hours. */
export const LOCAL_HALF_LIFE_HOURS = 72;

export type RankedEvidence = EvidenceOrigin & {
  type: EvidenceType;
  /** "This evidence helped" votes. */
  helpfulVotes: number;
};

export type RankedClaim = {
  status: ClaimStatus;
  evidence: readonly RankedEvidence[];
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** 1 with no votes, rising slowly (each doubling of votes adds the same small step), never above MAX_HELPFUL_BOOST. */
export function helpfulBoost(helpfulVotes: number): number {
  const votes = Math.max(0, Math.floor(helpfulVotes) || 0);
  return clamp(1 + 0.03 * Math.log2(1 + votes), 1, MAX_HELPFUL_BOOST);
}

/** What one piece of evidence is worth, before independence is considered. */
export function evidenceWeight(evidence: Pick<RankedEvidence, "type" | "helpfulVotes">): number {
  return clamp(EVIDENCE_TYPE_WEIGHT[evidence.type] * helpfulBoost(evidence.helpfulVotes), 0, MAX_SOURCE_WEIGHT);
}

/**
 * How strong the evidence behind a claim is, from 0 to 1. Each INDEPENDENT source contributes the weight of the best
 * thing it gave; more independent sources always help, each a little less than the last, and nothing reaches 1. Ten
 * links from one owner are one source.
 */
export function evidenceStrength(evidence: readonly RankedEvidence[]): number {
  let unexplained = 1;
  for (const cluster of clusterByIndependence(evidence)) {
    unexplained *= 1 - Math.max(...cluster.items.map(evidenceWeight));
  }
  return 1 - unexplained;
}

/** One claim's score, from 0 to 1. */
export function claimScore(claim: RankedClaim): number {
  return STATUS_WEIGHT[claim.status] * (STATUS_FLOOR + (1 - STATUS_FLOOR) * evidenceStrength(claim.evidence));
}

/** A post's visibility score, from 0 to 1: the average of its claims' scores. */
export function postScore(claims: readonly RankedClaim[]): number {
  if (claims.length === 0) return NO_CLAIMS_SCORE;
  return claims.reduce((sum, claim) => sum + claimScore(claim), 0) / claims.length;
}

/** Is the post carried into the wide feeds? */
export function isBoosted(visibilityScore: number): boolean {
  return visibilityScore >= WIDE_FEED_THRESHOLD;
}

/** How much of its recency a post still has: 1 when new, 0.5 after one half-life. */
export function recency(postedAt: Date, now: Date, halfLifeHours = BREAKING_HALF_LIFE_HOURS): number {
  const ageHours = Math.max(0, now.getTime() - postedAt.getTime()) / 3_600_000;
  return Math.pow(0.5, ageHours / halfLifeHours);
}

/**
 * Where a report sits in Breaking. Newest first, fading with age; among reports of the same age, the better evidenced
 * one is higher. A new report with no evidence still appears (it is breaking news), but lower than one with evidence.
 */
export function breakingScore(visibilityScore: number, postedAt: Date, now: Date, halfLifeHours = BREAKING_HALF_LIFE_HOURS): number {
  return recency(postedAt, now, halfLifeHours) * (BREAKING_RECENCY_FLOOR + (1 - BREAKING_RECENCY_FLOOR) * clamp(visibilityScore, 0, 1));
}

/** Where a post sits on its place's page: the same rule as Breaking, on a slower clock. */
export function localScore(visibilityScore: number, postedAt: Date, now: Date): number {
  return breakingScore(visibilityScore, postedAt, now, LOCAL_HALF_LIFE_HOURS);
}

// ---------------------------------------------------------------- Nearby (the owner's spec, 29 October 2026)
//
// "Rank by accuracy, relevance, recency, and the reporter's track record, not just watch time. During breaking events,
// switch to chronological order." Breaking is that chronological feed (lib/posts/queries.ts); Nearby is the ranked one,
// for the reporter's own area. Each part is a factor around 1, so none of them can carry a post alone:
// - recency: half of it gone every NEARBY_HALF_LIFE_HOURS;
// - evidence: the post's visibility score, as in Breaking's old order;
// - accuracy: its label (Verified higher, Disputed lower, False far lower). The label itself never moves for
//   popularity (lib/posts/labels.ts), and so nor does this;
// - relevance: how near its place is to the reader's;
// - track record: how the reporter's earlier posts were labelled, with a prior, so a newcomer starts in the middle.
// Likes, views, shares and watch time are not inputs.

/** Nearby: places within this many kilometres of the reader's own are near. */
export const NEARBY_KM = 25;
/** Nearby: a post loses half its recency every this many hours. */
export const NEARBY_HALF_LIFE_HOURS = 24;
/** Nearby: how much a post's label counts. */
export const LABEL_WEIGHT = { VERIFIED: 1.25, UNVERIFIED: 1, DISPUTED: 0.6, FALSE: 0.15 } as const;

/** What a reporter's earlier posts were labelled (their own posts, labels as they stand). */
export type LabelRecord = { verified: number; disputed: number; false: number };

/**
 * A reporter's track record as a factor: 0.8 for one whose posts were all found false, 1.2 for one whose posts were all
 * verified, and 1 for a newcomer (two imagined posts, one good and one not, start everyone in the middle).
 */
export function trackRecordFactor(record: LabelRecord): number {
  const good = record.verified + 1;
  const bad = record.false + 0.5 * record.disputed + 1;
  return 0.8 + 0.4 * (good / (good + bad));
}

/** How relevant a place this far away is: 1 at the reader's own place, half at NEARBY_KM. */
export function closeness(distanceKm: number): number {
  return 1 - 0.5 * clamp(distanceKm / NEARBY_KM, 0, 1);
}

/** Where a post sits in Nearby (the parts above, multiplied). */
export function nearbyScore(post: { visibilityScore: number; postedAt: Date; status: keyof typeof LABEL_WEIGHT; distanceKm: number; track: LabelRecord }, now: Date): number {
  return (
    recency(post.postedAt, now, NEARBY_HALF_LIFE_HOURS) *
    (BREAKING_RECENCY_FLOOR + (1 - BREAKING_RECENCY_FLOOR) * clamp(post.visibilityScore, 0, 1)) *
    LABEL_WEIGHT[post.status] *
    closeness(post.distanceKm) *
    trackRecordFactor(post.track)
  );
}
