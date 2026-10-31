// "Not interested" (the owner's spec, 29 October 2026: long-press "for options (not interested, speed, captions, report)";
// "Watch history, Not interested, reset"): a post the reader does not want to see again is left out of their feeds and
// clips. Only they know: nobody is told, and it moves nothing for anyone else. Cleared in Settings.
import { db } from "@/lib/db";

export async function setNotInterested(userId: string, postId: string, on: boolean): Promise<void> {
  if (!on) {
    await db.notInterested.deleteMany({ where: { userId, postId } });
    return;
  }
  if (!(await db.post.count({ where: { id: postId } }))) return;
  await db.notInterested.upsert({ where: { userId_postId: { userId, postId } }, create: { userId, postId }, update: {} });
}

/** Clears them all (Settings, "Content and feed"). */
export async function resetNotInterested(userId: string): Promise<number> {
  return (await db.notInterested.deleteMany({ where: { userId } })).count;
}
