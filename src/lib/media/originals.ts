// Footage posted again by someone who did not record it (the owner's spec, 29 October 2026: "Stolen footage detection:
// flag re-uploads of someone else's video and credit the original reporter"; and "Original source chain: see where a
// video first appeared and how it spread").
//
// A file is the same as an earlier one when it arrived as the same file (its fingerprint as it arrived, sourceSha256),
// or as a copy of the earlier one as published here (downloaded and posted again: its fingerprint as it arrived is the
// earlier one's as stored, sha256). When a post's file was posted before by someone else, the file is marked a copy of
// the earliest one, and the post credits that reporter: "First posted by @them". Near copies, cut or re-encoded, are
// looked for after it is posted, and a moderator decides: lib/media/near-copies.ts.
import { db } from "@/lib/db";
import { hideWhoAndWhere } from "@/lib/posts/anonymous";

/** Looks for near copies among a post's files (lib/media/near-copies.ts). */
export const NEAR_COPY_JOB = "media.near-copy";

/** Marks each of a post's files that someone else posted first. Returns how many were. */
export async function creditOriginals(postId: string): Promise<number> {
  const files = await db.mediaAsset.findMany({ where: { postId, originalAssetId: null }, select: { id: true, sha256: true, sourceSha256: true, uploaderId: true, createdAt: true } });
  let marked = 0;
  for (const file of files) {
    const prints = [file.sha256, file.sourceSha256].filter((print): print is string => Boolean(print));
    const first = await db.mediaAsset.findFirst({
      where: {
        OR: [{ sha256: { in: prints } }, { sourceSha256: { in: prints } }],
        id: { not: file.id },
        uploaderId: { not: file.uploaderId },
        status: "READY",
        createdAt: { lt: file.createdAt },
        originalAssetId: null,
        post: { removedAt: null },
      },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (!first) continue;
    await db.mediaAsset.update({ where: { id: file.id }, data: { originalAssetId: first.id } });
    marked += 1;
  }
  return marked;
}

/** Where a post's footage first appeared (the earliest post of it by someone else), if anywhere. */
export async function firstPostedIn(postId: string) {
  const copy = await db.mediaAsset.findFirst({
    where: { postId, originalAssetId: { not: null } },
    select: { original: { select: { createdAt: true, post: { select: { id: true, headline: true, createdAt: true, anonymous: true, author: { select: { username: true, displayName: true } } } } } } },
  });
  return copy?.original?.post ?? null;
}

/**
 * How a post spread (its "source chain"): where its footage first appeared, then who reposted and quoted it, in order.
 * Messages it was sent in are private: only how many.
 */
export async function sourceChain(postId: string) {
  const [first, reposts, quotes, sentIn] = await Promise.all([
    firstPostedIn(postId),
    db.vote.findMany({ where: { postId, kind: "REPOST" }, orderBy: { createdAt: "asc" }, take: 100, select: { createdAt: true, user: { select: { username: true, displayName: true } } } }),
    db.post.findMany({ where: { quoteOfId: postId, removedAt: null }, orderBy: { createdAt: "asc" }, take: 100, select: { id: true, createdAt: true, anonymous: true, author: { select: { username: true, displayName: true } } } }),
    db.message.count({ where: { sharedPostId: postId } }),
  ]);
  // (an anonymous post in it, this one's original or a quote of it, is by nobody in particular: lib/posts/anonymous.ts)
  return hideWhoAndWhere({ first, reposts, quotes, sentIn }, null);
}
