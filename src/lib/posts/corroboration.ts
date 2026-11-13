// "I saw this too" (the owner's spec, 29 October 2026): someone saying they witnessed what a report shows. It counts
// towards the report's confidence meter (lib/posts/confidence.ts), more when they were near, and puts the report in
// front of verifiers (lib/posts/verification.ts); it never changes the report's label, which only evidence and
// verifiers decide (lib/posts/status.ts). How near they were is worked out on their phone, from where it was when they
// said it, and only the distance is sent: their position never leaves the phone.
import { db } from "@/lib/db";
import { take } from "@/lib/moderation/limits";
import { notify } from "@/lib/notifications";
import { DISTANCE_MAX, ON_SCENE_METRES } from "@/lib/posts/capture";

export { DISTANCE_MAX, ON_SCENE_METRES };

/**
 * Says, or takes back, "I saw this too" on someone else's report. `distance`: metres from the report's place, as their
 * phone worked it out, or null. Returns whether they now say so.
 */
/**
 * `want`: only say it (true) or only take it back (false), as one tapped with no connection says; `at`: when it was
 * tapped (app/api/taps/route.ts).
 */
export async function toggleCorroborate(userId: string, postId: string, distance: number | null = null, want?: boolean, at?: Date): Promise<boolean> {
  // (an account in its first day may say it a third as often: the owner, 12 November 2026, "anti-gaming protection ...
  // rate limits"; lib/moderation/limits.ts)
  const saying = await db.user.findUnique({ where: { id: userId }, select: { createdAt: true } });
  take("corroborate", userId, { createdAt: saying?.createdAt ?? null });
  const post = await db.post.findUnique({ where: { id: postId }, select: { removedAt: true, parentId: true, authorId: true, stance: true } });
  if (!post || post.removedAt || post.parentId || post.authorId === userId || post.stance === "OPINION") return false;
  const existing = await db.vote.findFirst({ where: { userId, kind: "CORROBORATE", postId }, select: { id: true } });
  if (existing) {
    if (want === true) return true;
    await db.vote.delete({ where: { id: existing.id } });
    return false;
  }
  if (want === false) return false;
  const metres = typeof distance === "number" && Number.isFinite(distance) && distance >= 0 && distance <= DISTANCE_MAX ? Math.round(distance) : null;
  await db.vote.create({ data: { userId, kind: "CORROBORATE", postId, distance: metres, ...(at ? { createdAt: at } : {}) } });
  // (the author is told once, however often it is taken back and said again)
  const told = await db.notification.findFirst({ where: { userId: post.authorId, kind: "CORROBORATED", actorId: userId, postId }, select: { id: true } });
  if (!told) await notify({ userId: post.authorId, kind: "CORROBORATED", actorId: userId, postId, detail: metres !== null && metres <= ON_SCENE_METRES ? "on scene" : null });
  // (the first time anyone has said so, for any of their posts: a celebration, lib/posts/milestones.ts)
  const { afterConfirmation } = await import("@/lib/posts/milestones");
  await afterConfirmation(post.authorId, postId);
  return true;
}

/** How many say they saw it, and how many of them were on scene. */
export async function witnessesOf(postId: string): Promise<{ witnesses: number; onScene: number }> {
  const [witnesses, onScene] = await Promise.all([
    db.vote.count({ where: { postId, kind: "CORROBORATE" } }),
    db.vote.count({ where: { postId, kind: "CORROBORATE", distance: { lte: ON_SCENE_METRES } } }),
  ]);
  return { witnesses, onScene };
}
