// How many INDEPENDENT sources stand behind a claim.
//
// Ten links are not ten sources if they lead back to one place. Two pieces of evidence count as one when:
//   - they come from the same source (the same outlet, the same public body, the same reporter here), or
//   - their sources are in the same group: outlets with one owner, or reports that all repeat one original
//     (a wire story, a single press release). Groups are data (the SourceGroup table), not code.
// A piece of evidence with no known source is counted with everything else its submitter attached without one, so
// nobody can raise a count by uploading the same thing many times.
//
// Pure functions: no database, no clock. The same input always gives the same answer.

export type EvidenceOrigin = {
  /** The piece of evidence (or counter-evidence). */
  id: string;
  /** Its source, if one is known. */
  sourceId: string | null;
  /** The group its source belongs to, if any. */
  sourceGroupId: string | null;
  /** Who attached it. */
  submittedById: string;
};

/** The key two pieces of evidence share exactly when they count as ONE source. */
export function independenceKey(origin: EvidenceOrigin): string {
  if (origin.sourceGroupId) return `group:${origin.sourceGroupId}`;
  if (origin.sourceId) return `source:${origin.sourceId}`;
  return `unsourced:${origin.submittedById}`;
}

/** The evidence, clustered: each cluster is one independent source. In first-seen order, so the result is stable. */
export function clusterByIndependence<T extends EvidenceOrigin>(evidence: readonly T[]): { key: string; items: T[] }[] {
  const clusters = new Map<string, T[]>();
  for (const item of evidence) {
    const key = independenceKey(item);
    const cluster = clusters.get(key);
    if (cluster) cluster.push(item);
    else clusters.set(key, [item]);
  }
  return [...clusters].map(([key, items]) => ({ key, items }));
}

/** The number of independent sources among these pieces of evidence. */
export function countIndependentSources(evidence: readonly EvidenceOrigin[]): number {
  return clusterByIndependence(evidence).length;
}
