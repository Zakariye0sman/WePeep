// The one label every post carries (the owner's spec, 29 October 2026: "Verification labels on every post: Verified,
// Unverified, Disputed, False", and "popularity never changes status: a post with a million likes and no verification
// still says Unverified"). It is worked out from what a verifier decided and from its claims' badges, and from nothing
// else: likes, views, reposts and "I saw this too" never enter it (a witness counts towards the confidence meter
// instead, lib/posts/confidence.ts). docs/features/verification.md has the rules in full.
//
// In order:
// 1. A verifier's decision that stands (the latest one not withdrawn) is the label.
// 2. Otherwise its claims': every claim contradicted by the evidence, False; any claim disputed or contradicted, or
//    context a moderator added after a "misleading" report was upheld, Disputed; every claim supported and at least one
//    corroborated by independent sources, Verified; anything else, or no claim marked, Unverified.
// An opinion is not reporting: it says "Opinion" where a report would say Unverified, but it can still be Disputed or
// False, by a verifier or by the evidence against a claim in it.
import { db } from "@/lib/db";
import { postLabel, worsened, type PostStatus } from "@/lib/posts/labels";

export * from "@/lib/posts/labels";

/**
 * Works a post's label out again and keeps it. Returns the label before and after (equal when nothing changed). When it
 * got worse (now Disputed or False), the people who saw or shared the post are told.
 */
export async function refreshPostStatus(postId: string): Promise<{ before: PostStatus; after: PostStatus } | null> {
  const post = await db.post.findUnique({
    where: { id: postId },
    select: {
      authorId: true,
      status: true,
      contextNote: true,
      claims: { select: { status: true } },
      verifications: { where: { withdrawnAt: null }, orderBy: { createdAt: "desc" }, take: 1, select: { verdict: true } },
    },
  });
  if (!post) return null;
  const after = postLabel({ verdict: post.verifications[0]?.verdict ?? null, claims: post.claims, contextNote: post.contextNote });
  if (after === post.status) return { before: post.status, after };
  await db.post.update({ where: { id: postId }, data: { status: after, statusAt: new Date() } });
  if (worsened(post.status, after)) {
    const { tellWhoShared } = await import("@/lib/posts/corrections");
    await tellWhoShared(postId, after === "FALSE" ? "rated false" : "disputed");
  }
  // (a number of confirmed reports, celebrated: lib/posts/milestones.ts)
  if (after === "VERIFIED") {
    const { afterVerified } = await import("@/lib/posts/milestones");
    await afterVerified(post.authorId);
  }
  return { before: post.status, after };
}
