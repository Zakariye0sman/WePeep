// Notifications turned off for one post (the owner, 5 November 2026, as X's "Mute this conversation" and Facebook's
// "Turn off notifications for this post"): replies, likes, reposts and anything else on it or in its thread are not
// told to them (lib/notifications/index.ts, notify). What concerns their account, or a moderator's decision, still is.
// Only they know; the post's author is not told.
import { db } from "@/lib/db";

/** The post a mute is kept for: the start of its thread, so the whole conversation goes quiet. */
async function threadOf(postId: string): Promise<string | null> {
  const post = await db.post.findUnique({ where: { id: postId }, select: { id: true, rootId: true } });
  return post ? post.rootId ?? post.id : null;
}

/** Turns notifications off (or on again) for a post and its thread. Whether they are off now. */
export async function mutePost(userId: string, postId: string, off: boolean): Promise<boolean> {
  const root = await threadOf(postId);
  if (!root) return false;
  if (!off) {
    await db.postMute.deleteMany({ where: { userId, postId: root } });
    return false;
  }
  await db.postMute.upsert({ where: { userId_postId: { userId, postId: root } }, create: { userId, postId: root }, update: {} });
  return true;
}

/** Whether they turned notifications off for this post's thread. */
export async function postMuted(userId: string | null | undefined, postId: string): Promise<boolean> {
  if (!userId) return false;
  const root = await threadOf(postId);
  return Boolean(root && (await db.postMute.count({ where: { userId, postId: root } })));
}
