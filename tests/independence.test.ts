// Source independence: links that lead back to one place count once.
import { describe, expect, it } from "vitest";

import { clusterByIndependence, countIndependentSources, independenceKey, type EvidenceOrigin } from "@/lib/claims/independence";

let next = 0;
/** A piece of evidence; anything not said is unique to it. */
function evidence(parts: Partial<EvidenceOrigin> = {}): EvidenceOrigin {
  next += 1;
  return { id: `e${next}`, sourceId: `s${next}`, sourceGroupId: null, submittedById: `u${next}`, ...parts };
}

describe("counting independent sources", () => {
  it("counts nothing as no sources", () => {
    expect(countIndependentSources([])).toBe(0);
  });

  it("counts different sources with no shared group separately", () => {
    for (const howMany of [1, 2, 3, 7]) {
      const items = Array.from({ length: howMany }, () => evidence());
      expect(countIndependentSources(items)).toBe(howMany);
    }
  });

  it("counts several pieces from the same source once", () => {
    const items = [evidence({ sourceId: "herald" }), evidence({ sourceId: "herald" }), evidence({ sourceId: "herald" })];
    expect(countIndependentSources(items)).toBe(1);
  });

  it("counts sources that share an owner or an origin once, however many outlets there are", () => {
    const sameOwner = ["a", "b", "c", "d"].map((sourceId) => evidence({ sourceId, sourceGroupId: "one-owner" }));
    expect(countIndependentSources(sameOwner)).toBe(1);
    const withAnOutsider = [...sameOwner, evidence({ sourceId: "independent" })];
    expect(countIndependentSources(withAnOutsider)).toBe(2);
    const twoGroups = [...sameOwner, evidence({ sourceGroupId: "wire-story" }), evidence({ sourceGroupId: "wire-story" })];
    expect(countIndependentSources(twoGroups)).toBe(2);
  });

  it("lets nobody raise the count by attaching unsourced things many times", () => {
    const fromOnePerson = Array.from({ length: 5 }, () => evidence({ sourceId: null, submittedById: "one-person" }));
    expect(countIndependentSources(fromOnePerson)).toBe(1);
    const fromTwoPeople = [...fromOnePerson, evidence({ sourceId: null, submittedById: "someone-else" })];
    expect(countIndependentSources(fromTwoPeople)).toBe(2);
  });

  it("treats a known source as distinct from the unsourced things its submitter attached", () => {
    const items = [evidence({ sourceId: "records-office", submittedById: "ana" }), evidence({ sourceId: null, submittedById: "ana" })];
    expect(countIndependentSources(items)).toBe(2);
  });

  it("does not depend on the order the evidence is in", () => {
    const items = [evidence({ sourceGroupId: "g" }), evidence(), evidence({ sourceGroupId: "g" }), evidence({ sourceId: "x" }), evidence({ sourceId: "x" })];
    const reversed = [...items].reverse();
    expect(countIndependentSources(reversed)).toBe(countIndependentSources(items));
    expect(countIndependentSources(items)).toBe(3);
  });
});

describe("clustering", () => {
  it("puts every piece in exactly one cluster, and keeps the order they were first seen in", () => {
    const first = evidence({ sourceGroupId: "g" });
    const second = evidence({ sourceId: "x" });
    const third = evidence({ sourceGroupId: "g" });
    const clusters = clusterByIndependence([first, second, third]);
    expect(clusters.map((cluster) => cluster.items.map((item) => item.id))).toEqual([[first.id, third.id], [second.id]]);
    expect(clusters.flatMap((cluster) => cluster.items)).toHaveLength(3);
  });

  it("gives two pieces the same key exactly when they are one source", () => {
    const groupWins = independenceKey(evidence({ sourceId: "a", sourceGroupId: "g" }));
    expect(groupWins).toBe(independenceKey(evidence({ sourceId: "b", sourceGroupId: "g" })));
    expect(groupWins).not.toBe(independenceKey(evidence({ sourceId: "a", sourceGroupId: null })));
    // a group, a source and a person that happen to share a name are still three different things
    const keys = new Set([
      independenceKey(evidence({ sourceGroupId: "same" })),
      independenceKey(evidence({ sourceId: "same", sourceGroupId: null })),
      independenceKey(evidence({ sourceId: null, submittedById: "same" })),
    ]);
    expect(keys.size).toBe(3);
  });
});
