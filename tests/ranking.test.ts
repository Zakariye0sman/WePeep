// The ranking formula: reach is earned by evidence, not engagement.
import { describe, expect, it } from "vitest";

import { CLAIM_STATUSES, EVIDENCE_TYPES, type ClaimStatus, type EvidenceType } from "@/lib/claims/status";
import {
  BREAKING_HALF_LIFE_HOURS,
  EVIDENCE_TYPE_WEIGHT,
  MAX_HELPFUL_BOOST,
  NO_CLAIMS_SCORE,
  STATUS_WEIGHT,
  WIDE_FEED_THRESHOLD,
  breakingScore,
  claimScore,
  evidenceStrength,
  evidenceWeight,
  helpfulBoost,
  isBoosted,
  postScore,
  recency,
  type RankedClaim,
  type RankedEvidence,
} from "@/lib/posts/ranking";

let next = 0;
/** One piece of evidence from a source of its own, unless said otherwise. */
function evidence(type: EvidenceType = "NEWS_ARTICLE", parts: Partial<RankedEvidence> = {}): RankedEvidence {
  next += 1;
  return { id: `e${next}`, sourceId: `s${next}`, sourceGroupId: null, submittedById: `u${next}`, type, helpfulVotes: 0, ...parts };
}
const claim = (status: ClaimStatus, items: RankedEvidence[] = []): RankedClaim => ({ status, evidence: items });

describe("evidence strength", () => {
  it("is nothing with no evidence and never reaches certainty", () => {
    expect(evidenceStrength([])).toBe(0);
    const everything = EVIDENCE_TYPES.flatMap((type) => [evidence(type), evidence(type), evidence(type)]);
    expect(evidenceStrength(everything)).toBeLessThan(1);
    expect(evidenceStrength(everything)).toBeGreaterThan(0.99);
  });

  it("rises with each independent source, each adding less than the last", () => {
    const strengths = [1, 2, 3, 4, 5].map((count) => evidenceStrength(Array.from({ length: count }, () => evidence("NEWS_ARTICLE"))));
    for (let i = 1; i < strengths.length; i += 1) {
      expect(strengths[i]).toBeGreaterThan(strengths[i - 1]);
    }
    const gains = strengths.slice(1).map((value, i) => value - strengths[i]);
    for (let i = 1; i < gains.length; i += 1) {
      expect(gains[i]).toBeLessThan(gains[i - 1]);
    }
  });

  it("counts ten links from one owner as one source", () => {
    const oneOwner = Array.from({ length: 10 }, () => evidence("NEWS_ARTICLE", { sourceGroupId: "one-owner" }));
    expect(evidenceStrength(oneOwner)).toBeCloseTo(evidenceStrength([evidence("NEWS_ARTICLE")]), 10);
    const twoIndependent = [evidence("NEWS_ARTICLE"), evidence("NEWS_ARTICLE")];
    expect(evidenceStrength(twoIndependent)).toBeGreaterThan(evidenceStrength(oneOwner));
  });

  it("takes the best thing a source gave, not the sum of everything it gave", () => {
    const sameSource = { sourceId: "city-hall" };
    const mixed = [evidence("OPINION", sameSource), evidence("OFFICIAL_RECORD", sameSource), evidence("NEWS_ARTICLE", sameSource)];
    expect(evidenceStrength(mixed)).toBeCloseTo(evidenceStrength([evidence("OFFICIAL_RECORD")]), 10);
  });

  it("weighs a primary document or an official record above a news article, and an opinion piece least", () => {
    const strength = (type: EvidenceType) => evidenceStrength([evidence(type)]);
    expect(strength("PRIMARY_DOCUMENT")).toBeGreaterThan(strength("OFFICIAL_RECORD"));
    expect(strength("OFFICIAL_RECORD")).toBeGreaterThan(strength("NEWS_ARTICLE"));
    expect(strength("FOOTAGE")).toBeGreaterThan(strength("NEWS_ARTICLE"));
    for (const type of EVIDENCE_TYPES.filter((type) => type !== "OPINION")) {
      expect(strength(type)).toBeGreaterThan(strength("OPINION"));
    }
    expect(Object.keys(EVIDENCE_TYPE_WEIGHT).sort()).toEqual([...EVIDENCE_TYPES].sort());
  });
});

describe("helpful-evidence votes", () => {
  it("nudge a piece of evidence within a small fixed range and no further", () => {
    expect(helpfulBoost(0)).toBe(1);
    const boosts = [0, 1, 5, 50, 5_000, 5_000_000].map(helpfulBoost);
    for (let i = 1; i < boosts.length; i += 1) {
      expect(boosts[i]).toBeGreaterThanOrEqual(boosts[i - 1]);
    }
    expect(Math.max(...boosts)).toBeLessThanOrEqual(MAX_HELPFUL_BOOST);
    expect(helpfulBoost(-10)).toBe(1);
    expect(helpfulBoost(Number.NaN)).toBe(1);
  });

  it("cannot make an opinion piece outweigh a news article, or lift an unsupported claim", () => {
    const votedOpinion = evidenceWeight({ type: "OPINION", helpfulVotes: 1_000_000 });
    expect(votedOpinion).toBeLessThan(evidenceWeight({ type: "NEWS_ARTICLE", helpfulVotes: 0 }));
    const unsupported = claim("UNSUPPORTED", [evidence("OPINION", { helpfulVotes: 1_000_000 })]);
    expect(claimScore(unsupported)).toBeLessThan(WIDE_FEED_THRESHOLD);
  });
});

describe("a claim's score", () => {
  it("follows the status: corroborated above supported above disputed above unsupported above contradicted", () => {
    const sameEvidence = () => [evidence("NEWS_ARTICLE"), evidence("OFFICIAL_RECORD")];
    const order: ClaimStatus[] = ["CORROBORATED", "SUPPORTED", "DISPUTED", "UNSUPPORTED", "CONTRADICTED"];
    const scores = order.map((status) => claimScore(claim(status, sameEvidence())));
    for (let i = 1; i < scores.length; i += 1) {
      expect(scores[i]).toBeLessThan(scores[i - 1]);
    }
    expect(Object.keys(STATUS_WEIGHT).sort()).toEqual([...CLAIM_STATUSES].sort());
  });

  it("is zero for a claim the evidence contradicts, whatever is attached to it", () => {
    expect(claimScore(claim("CONTRADICTED", [evidence("PRIMARY_DOCUMENT"), evidence("OFFICIAL_RECORD")]))).toBe(0);
  });

  it("stays between 0 and 1", () => {
    for (const status of CLAIM_STATUSES) {
      for (const items of [[], [evidence("OPINION")], EVIDENCE_TYPES.map((type) => evidence(type, { helpfulVotes: 999 }))]) {
        const score = claimScore(claim(status, items));
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("a post's visibility", () => {
  it("is the average of its claims, so padding a post with unsupported claims lowers it", () => {
    const strong = claim("CORROBORATED", [evidence("OFFICIAL_RECORD"), evidence("NEWS_ARTICLE")]);
    const alone = postScore([strong]);
    const padded = postScore([strong, claim("UNSUPPORTED"), claim("UNSUPPORTED"), claim("UNSUPPORTED")]);
    expect(padded).toBeLessThan(alone);
    expect(postScore([strong, strong])).toBeCloseTo(alone, 10);
  });

  it("gives a post with no marked claims a low fixed score: shown, not boosted", () => {
    expect(postScore([])).toBe(NO_CLAIMS_SCORE);
    expect(isBoosted(postScore([]))).toBe(false);
  });

  it("carries evidence-backed posts into the wide feeds and leaves unsupported ones out", () => {
    expect(isBoosted(postScore([claim("SUPPORTED", [evidence("NEWS_ARTICLE")])]))).toBe(true);
    expect(isBoosted(postScore([claim("CORROBORATED", [evidence("NEWS_ARTICLE"), evidence("FOOTAGE")])]))).toBe(true);
    expect(isBoosted(postScore([claim("UNSUPPORTED")]))).toBe(false);
    expect(isBoosted(postScore([claim("CONTRADICTED", [evidence("NEWS_ARTICLE")])]))).toBe(false);
    expect(isBoosted(WIDE_FEED_THRESHOLD)).toBe(true);
  });

  it("has no input for likes, replies or views: engagement cannot change a score", () => {
    const quiet = { status: "SUPPORTED" as const, evidence: [evidence("NEWS_ARTICLE", { sourceId: "same" })] };
    // (the same claim with engagement numbers bolted on: the formula has nowhere to read them from)
    const viral = { ...quiet, evidence: [evidence("NEWS_ARTICLE", { sourceId: "same" })], likes: 250_000, replies: 80_000, views: 9_000_000, shares: 40_000 };
    expect(postScore([viral])).toBe(postScore([quiet]));
    expect(postScore.length).toBe(1);
    expect(claimScore.length).toBe(1);
  });
});

describe("Breaking", () => {
  const now = new Date("2031-05-04T12:00:00Z");
  const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000);

  it("halves a report's recency every half-life", () => {
    expect(recency(now, now)).toBe(1);
    expect(recency(hoursAgo(BREAKING_HALF_LIFE_HOURS), now)).toBeCloseTo(0.5, 10);
    expect(recency(hoursAgo(2 * BREAKING_HALF_LIFE_HOURS), now)).toBeCloseTo(0.25, 10);
    expect(recency(new Date(now.getTime() + 60_000), now)).toBe(1);   // a clock a minute ahead is not "the future"
  });

  it("puts the newer of two equally evidenced reports first, and the better evidenced of two equally new ones", () => {
    expect(breakingScore(0.6, hoursAgo(1), now)).toBeGreaterThan(breakingScore(0.6, hoursAgo(5), now));
    expect(breakingScore(0.9, hoursAgo(2), now)).toBeGreaterThan(breakingScore(0.1, hoursAgo(2), now));
  });

  it("still shows a brand-new report with no evidence, below one with evidence", () => {
    const bare = breakingScore(NO_CLAIMS_SCORE, now, now);
    expect(bare).toBeGreaterThan(0);
    expect(bare).toBeLessThan(breakingScore(0.8, now, now));
  });
});
