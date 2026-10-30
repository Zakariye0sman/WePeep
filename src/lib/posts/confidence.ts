// How well supported a report is (the owner's spec, 29 October 2026: "a simple bar showing how well-supported an event
// is (number of witnesses, angles, and verified sources), instead of a yes/no label"). Shown beside the label, never in
// place of it. Its parts, all counted, none of them likes or views:
// - independent sources: the most independent sources behind any one of its claims (lib/claims/independence.ts);
// - witnesses: people who said "I saw this too", those on scene counting more (lib/posts/corroboration.ts);
// - angles: other people's footage of it (pictures or videos under it, or quoting it).
// A verifier's decision bounds it: Verified lifts it to at least "Well supported"; Disputed holds it below the middle;
// False sets it to nothing.
import { db } from "@/lib/db";
import { ON_SCENE_METRES } from "@/lib/posts/capture";
import { plural } from "@/lib/site/format";
import type { PostStatus } from "@/lib/posts/status";

export type ConfidenceInput = { status: PostStatus; sources: number; witnesses: number; onScene: number; angles: number };
export type Confidence = { score: number; words: string; parts: string[] };

export const CONFIDENCE_WORDS = [
  [80, "Strongly supported"],
  [50, "Well supported"],
  [20, "Some support"],
  [0, "Little support yet"],
] as const;

export function confidence({ status, sources, witnesses, onScene, angles }: ConfidenceInput): Confidence {
  let score = Math.min(100, sources * 22 + onScene * 12 + Math.max(0, witnesses - onScene) * 4 + angles * 10);
  if (status === "VERIFIED") score = Math.max(score, 80);
  if (status === "DISPUTED") score = Math.min(score, 45);
  if (status === "FALSE") score = 0;
  const parts = [
    sources ? plural(sources, "independent source") : null,
    witnesses ? `${plural(witnesses, "witness", "witnesses")}${onScene ? ` (${onScene} on scene)` : ""}` : null,
    angles ? plural(angles, "other angle") : null,
  ].filter((part): part is string => part !== null);
  const words = status === "FALSE" ? "Shown to be false" : CONFIDENCE_WORDS.find(([at]) => score >= at)![1];
  return { score, words, parts };
}

/** A post's confidence, counted now. */
export async function confidenceOf(postId: string): Promise<Confidence | null> {
  const post = await db.post.findUnique({
    where: { id: postId },
    select: { authorId: true, status: true, claims: { select: { independentSourceCount: true } } },
  });
  if (!post) return null;
  const withFootage = { removedAt: null, authorId: { not: post.authorId }, media: { some: { status: "READY" as const, kind: { in: ["IMAGE" as const, "VIDEO" as const] } } } };
  const [witnesses, onScene, angles] = await Promise.all([
    db.vote.count({ where: { postId, kind: "CORROBORATE" } }),
    db.vote.count({ where: { postId, kind: "CORROBORATE", distance: { lte: ON_SCENE_METRES } } }),
    db.post.findMany({ where: { OR: [{ parentId: postId }, { quoteOfId: postId }], ...withFootage }, distinct: ["authorId"], select: { authorId: true } }),
  ]);
  return confidence({
    status: post.status,
    sources: Math.max(0, ...post.claims.map((claim) => claim.independentSourceCount)),
    witnesses,
    onScene,
    angles: angles.length,
  });
}
