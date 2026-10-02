// The badge on a claim: what the attached evidence gives, and what a fact-check may and may not change.
import { describe, expect, it } from "vitest";

import { CLAIM_STATUSES, FACT_CHECK_RATINGS, STATUS_LABEL, deriveStatus, statusFromEvidence, type AttachedEvidence, type EvidenceType } from "@/lib/claims/status";

let next = 0;
function evidence(type: EvidenceType = "NEWS_ARTICLE", parts: Partial<AttachedEvidence> = {}): AttachedEvidence {
  next += 1;
  return { id: `e${next}`, sourceId: `s${next}`, sourceGroupId: null, submittedById: `u${next}`, type, ...parts };
}
const several = (count: number, type: EvidenceType = "NEWS_ARTICLE") => Array.from({ length: count }, () => evidence(type));

describe("the status the evidence gives", () => {
  it("is Unsupported with nothing attached", () => {
    expect(deriveStatus({ evidence: [], counterEvidence: [] }).status).toBe("UNSUPPORTED");
  });

  it("is Supported with one independent source and Corroborated from two", () => {
    expect(deriveStatus({ evidence: several(1), counterEvidence: [] }).status).toBe("SUPPORTED");
    for (const count of [2, 3, 6]) {
      expect(deriveStatus({ evidence: several(count), counterEvidence: [] }).status).toBe("CORROBORATED");
    }
  });

  it("is not Corroborated by many links that share one owner", () => {
    const oneOwner = Array.from({ length: 6 }, () => evidence("NEWS_ARTICLE", { sourceGroupId: "one-owner" }));
    const result = deriveStatus({ evidence: oneOwner, counterEvidence: [] });
    expect(result.status).toBe("SUPPORTED");
    expect(result.supporting).toBe(1);
  });

  it("is Disputed when there is evidence both for and against", () => {
    expect(deriveStatus({ evidence: several(2), counterEvidence: several(1) }).status).toBe("DISPUTED");
    expect(deriveStatus({ evidence: several(1), counterEvidence: several(3) }).status).toBe("DISPUTED");
  });

  it("is Disputed by one source against and Contradicted by two with nothing for it", () => {
    expect(deriveStatus({ evidence: [], counterEvidence: several(1) }).status).toBe("DISPUTED");
    expect(deriveStatus({ evidence: [], counterEvidence: several(2) }).status).toBe("CONTRADICTED");
  });

  it("never counts an opinion piece as a source, for or against", () => {
    expect(deriveStatus({ evidence: several(4, "OPINION"), counterEvidence: [] }).status).toBe("UNSUPPORTED");
    expect(deriveStatus({ evidence: several(2), counterEvidence: several(5, "OPINION") }).status).toBe("CORROBORATED");
    const mixed = deriveStatus({ evidence: [evidence("OPINION"), evidence("OFFICIAL_RECORD")], counterEvidence: [] });
    expect([mixed.status, mixed.supporting]).toEqual(["SUPPORTED", 1]);
  });

  it("always says why, in a sentence", () => {
    for (const supporting of [0, 1, 2, 5]) {
      for (const countering of [0, 1, 2, 5]) {
        const { status, reason } = statusFromEvidence(supporting, countering);
        expect(CLAIM_STATUSES).toContain(status);
        expect(reason).toMatch(/^[A-Z0-9].+\.$/);   // (a sentence may open with a count: "2 independent sources ...")
      }
    }
    expect(Object.keys(STATUS_LABEL).sort()).toEqual([...CLAIM_STATUSES].sort());
    expect(STATUS_LABEL.CONTRADICTED).toBe("Contradicted by evidence");
  });
});

describe("what a fact-check may change", () => {
  it("may lower a status the evidence alone would give", () => {
    const two = () => several(2);
    expect(deriveStatus({ evidence: two(), counterEvidence: [], factCheckRating: "SUPPORTED" }).status).toBe("SUPPORTED");
    expect(deriveStatus({ evidence: two(), counterEvidence: [], factCheckRating: "UNSUPPORTED" }).status).toBe("UNSUPPORTED");
    expect(deriveStatus({ evidence: several(1), counterEvidence: several(1), factCheckRating: "CONTRADICTED" }).status).toBe("CONTRADICTED");
  });

  it("may never raise one: no analysis finds support that is not attached", () => {
    expect(deriveStatus({ evidence: [], counterEvidence: [], factCheckRating: "CORROBORATED" }).status).toBe("UNSUPPORTED");
    expect(deriveStatus({ evidence: [], counterEvidence: [], factCheckRating: "SUPPORTED" }).status).toBe("UNSUPPORTED");
    expect(deriveStatus({ evidence: several(1), counterEvidence: [], factCheckRating: "CORROBORATED" }).status).toBe("SUPPORTED");
    expect(deriveStatus({ evidence: several(2), counterEvidence: several(1), factCheckRating: "CORROBORATED" }).status).toBe("DISPUTED");
    expect(deriveStatus({ evidence: [], counterEvidence: several(2), factCheckRating: "DISPUTED" }).status).toBe("CONTRADICTED");
  });

  it("cannot call a claim contradicted or disputed with nothing attached against it", () => {
    expect(deriveStatus({ evidence: several(2), counterEvidence: [], factCheckRating: "CONTRADICTED" }).status).toBe("CORROBORATED");
    expect(deriveStatus({ evidence: [], counterEvidence: [], factCheckRating: "DISPUTED" }).status).toBe("UNSUPPORTED");
  });

  it("shows Unsupported when the analysis finds the attached evidence is not enough to judge", () => {
    const result = deriveStatus({ evidence: several(2), counterEvidence: [], factCheckRating: "INSUFFICIENT_EVIDENCE" });
    expect(result.status).toBe("UNSUPPORTED");
    expect(result.reason).toMatch(/not enough to judge/);
    // ...but it does not soften what the evidence itself already contradicts
    expect(deriveStatus({ evidence: [], counterEvidence: several(2), factCheckRating: "INSUFFICIENT_EVIDENCE" }).status).toBe("CONTRADICTED");
  });

  it("gives one of the five badges for every rating and every mix of evidence", () => {
    for (const rating of [null, ...FACT_CHECK_RATINGS]) {
      for (const supporting of [0, 1, 3]) {
        for (const countering of [0, 1, 3]) {
          const result = deriveStatus({ evidence: several(supporting), counterEvidence: several(countering), factCheckRating: rating });
          expect(CLAIM_STATUSES).toContain(result.status);
          expect([result.supporting, result.countering]).toEqual([supporting, countering]);
        }
      }
    }
  });
});
