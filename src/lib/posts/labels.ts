// The words and rules of a post's label, with nothing in them that needs the server, so the phone can use them too
// (the composer, the share warning). The rules themselves are explained in lib/posts/status.ts, which keeps labels up
// to date, and in docs/features/verification.md.
import type { PostStatus, Stance, Verdict } from "@/generated/prisma/client";

export type { PostStatus, Stance, Verdict };

export const STATUS_WORDS: Record<PostStatus, string> = {
  VERIFIED: "Verified",
  UNVERIFIED: "Unverified",
  DISPUTED: "Disputed",
  FALSE: "False",
};

export const STANCE_WORDS: Record<Stance, string> = {
  FIRSTHAND: "Firsthand",
  ANALYSIS: "Analysis",
  OPINION: "Opinion",
};

/** What each kind of post is, in a line: in the composer, and when the label is asked about. */
export const STANCE_MEANING: Record<Stance, string> = {
  FIRSTHAND: "What the reporter saw, heard or recorded themselves.",
  ANALYSIS: "Explaining or putting together what others reported.",
  OPINION: "The reporter's own view: not a report of what happened.",
};

/** What each label means, in a line: shown with it, and in "How verification works". */
export const STATUS_MEANING: Record<PostStatus, string> = {
  VERIFIED: "Checked and confirmed: by a verifier, or by independent sources for every claim in it.",
  UNVERIFIED: "Not confirmed yet. It may be true; nothing independent has backed it up so far.",
  DISPUTED: "Some of what it says is contradicted or contested by evidence, a verifier or a moderator's context.",
  FALSE: "Shown to be false: by a verifier, or by the evidence against every claim in it.",
};

export type LabelInput = {
  /** The verifier's decision that stands, if one does. */
  verdict: Verdict | null;
  claims: readonly { status: string }[];
  /** Context a moderator added (a "misleading" report upheld). */
  contextNote?: string | null;
};

/** The label (rule by rule, above). Nothing about how popular the post is goes in. */
export function postLabel({ verdict, claims, contextNote }: LabelInput): PostStatus {
  if (verdict) return verdict;
  if (claims.length > 0 && claims.every((claim) => claim.status === "CONTRADICTED")) return "FALSE";
  if (claims.some((claim) => claim.status === "DISPUTED" || claim.status === "CONTRADICTED") || contextNote) return "DISPUTED";
  if (claims.length > 0 && claims.every((claim) => claim.status === "SUPPORTED" || claim.status === "CORROBORATED") && claims.some((claim) => claim.status === "CORROBORATED")) {
    return "VERIFIED";
  }
  return "UNVERIFIED";
}

/** What a post's label says, as words: an opinion that nobody has found disputed or false says "Opinion". */
export function labelWords(status: PostStatus, stance: Stance | null): string {
  if (stance === "OPINION" && (status === "UNVERIFIED" || status === "VERIFIED")) return "Opinion";
  return STATUS_WORDS[status];
}

/** Worse news about a post than it had: the people who saw or shared it are told (lib/posts/corrections.ts). */
export function worsened(before: PostStatus, after: PostStatus): boolean {
  const rank: Record<PostStatus, number> = { VERIFIED: 0, UNVERIFIED: 1, DISPUTED: 2, FALSE: 3 };
  return rank[after] > rank[before] && (after === "DISPUTED" || after === "FALSE");
}

