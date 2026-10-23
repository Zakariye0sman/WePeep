// The badge on a claim, and why.
//
// Two things decide it, in this order:
//   1. What is attached. Independent sources for it and against it give a status by plain rules (below).
//   2. The fact-check, if one has run. It may LOWER the status the evidence alone would give (the links are there, but
//      they do not actually show what the claim says). It can never raise it: no analysis can make a claim
//      "Corroborated" that two independent sources do not stand behind.
// An opinion piece is evidence that someone holds a view. It never counts as a source for or against a claim.
//
// Pure functions: the same input always gives the same badge.

import { clusterByIndependence, type EvidenceOrigin } from "@/lib/claims/independence";

export const CLAIM_STATUSES = ["UNSUPPORTED", "SUPPORTED", "CORROBORATED", "DISPUTED", "CONTRADICTED"] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export const FACT_CHECK_RATINGS = [...CLAIM_STATUSES, "INSUFFICIENT_EVIDENCE"] as const;
export type FactCheckRating = (typeof FACT_CHECK_RATINGS)[number];

export const EVIDENCE_TYPES = ["PRIMARY_DOCUMENT", "FOOTAGE", "OFFICIAL_RECORD", "NEWS_ARTICLE", "DATA", "OPINION"] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

/** What the badge says, in the words people see. */
export const STATUS_LABEL: Record<ClaimStatus, string> = {
  UNSUPPORTED: "Unsupported",
  SUPPORTED: "Supported",
  CORROBORATED: "Corroborated",
  DISPUTED: "Disputed",
  CONTRADICTED: "Contradicted by evidence",
};

export type AttachedEvidence = EvidenceOrigin & { type: EvidenceType };

export type StatusInput = {
  evidence: readonly AttachedEvidence[];
  counterEvidence: readonly AttachedEvidence[];
  /** The current fact-check's rating, if one has run on exactly this evidence. */
  factCheckRating?: FactCheckRating | null;
};

export type StatusResult = {
  status: ClaimStatus;
  reason: string;
  /** Independent sources for the claim (opinion pieces not counted). */
  supporting: number;
  /** Independent sources against it (opinion pieces not counted). */
  countering: number;
};

const sources = (count: number) => `${count} independent ${count === 1 ? "source" : "sources"}`;

/** Independent sources among these, leaving out opinion pieces. */
export function countSubstantive(evidence: readonly AttachedEvidence[]): number {
  return clusterByIndependence(evidence.filter((item) => item.type !== "OPINION")).length;
}

/** The status the attached evidence gives by itself, before any analysis. */
export function statusFromEvidence(supporting: number, countering: number): { status: ClaimStatus; reason: string } {
  if (countering === 0) {
    if (supporting === 0) return { status: "UNSUPPORTED", reason: "No evidence is attached to this claim." };
    if (supporting === 1) return { status: "SUPPORTED", reason: "One source supports this claim. No independent source confirms it yet." };
    return { status: "CORROBORATED", reason: `${sources(supporting)} support this claim.` };
  }
  if (supporting === 0) {
    if (countering >= 2) return { status: "CONTRADICTED", reason: `${sources(countering)} contradict this claim and none supports it.` };
    return { status: "DISPUTED", reason: "One source contradicts this claim and none supports it." };
  }
  return { status: "DISPUTED", reason: `${sources(supporting)} support this claim and ${sources(countering)} contradict it.` };
}

/** The most a fact-check may conclude, given what is attached: it cannot find support that is not there. */
function allowedByEvidence(rating: ClaimStatus, supporting: number, countering: number): boolean {
  switch (rating) {
    case "UNSUPPORTED":
      return true;
    case "SUPPORTED":
      return supporting >= 1;
    case "CORROBORATED":
      return supporting >= 2;
    case "DISPUTED":
      return supporting >= 1 || countering >= 1;
    case "CONTRADICTED":
      return countering >= 1;
  }
}

/** How good a status is for the claim, for "may lower, never raise". */
const STANDING: Record<ClaimStatus, number> = { CONTRADICTED: 0, UNSUPPORTED: 1, DISPUTED: 2, SUPPORTED: 3, CORROBORATED: 4 };

export function deriveStatus(input: StatusInput): StatusResult {
  const supporting = countSubstantive(input.evidence);
  const countering = countSubstantive(input.counterEvidence);
  const byEvidence = statusFromEvidence(supporting, countering);
  const rating = input.factCheckRating ?? null;
  if (!rating) return { ...byEvidence, supporting, countering };

  if (rating === "INSUFFICIENT_EVIDENCE") {
    if (byEvidence.status === "UNSUPPORTED") return { ...byEvidence, supporting, countering };
    if (STANDING[byEvidence.status] > STANDING.UNSUPPORTED) {
      return { status: "UNSUPPORTED", reason: "Evidence is attached, but the analysis found it is not enough to judge the claim.", supporting, countering };
    }
    return { ...byEvidence, supporting, countering };   // (already contradicted by the evidence itself: not softened)
  }
  // A rating the evidence cannot bear, or one better than the evidence alone gives, is not applied.
  if (!allowedByEvidence(rating, supporting, countering) || STANDING[rating] > STANDING[byEvidence.status]) {
    return { ...byEvidence, supporting, countering };
  }
  if (rating === byEvidence.status) return { ...byEvidence, supporting, countering };
  const reasons: Record<ClaimStatus, string> = {
    UNSUPPORTED: "Evidence is attached, but the analysis found it does not support the claim.",
    SUPPORTED: "The analysis found the evidence supports the claim, but not that independent sources confirm it.",
    CORROBORATED: byEvidence.reason,
    DISPUTED: "The analysis found the evidence conflicts.",
    CONTRADICTED: "The analysis found the evidence contradicts the claim.",
  };
  return { status: rating, reason: reasons[rating], supporting, countering };
}
