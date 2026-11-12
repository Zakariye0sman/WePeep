// Celebrations (the owner, 12 November 2026: "First report posted: Your first report is live. First confirmation:
// Someone nearby confirmed what you saw. Milestones: 10 confirmed reports, One year reporting your neighbourhood."):
// each said once, as a notification with Peeper, happy, beside it (components/notifications/notification-list.tsx).
// The first report has its own notification (FIRST_REPORT, lib/posts/create.ts); these are the rest (MILESTONE, its
// `detail` saying which). Never anything about a label's meaning or how well a post is supported: only counts of what
// the reporter did, and what others said they saw.
import { db } from "@/lib/db";
import { notify } from "@/lib/notifications";

/** How many confirmed (Verified) reports are celebrated. */
export const CONFIRMED_COUNTS = [10, 25, 50, 100, 250, 500, 1000] as const;
const DAY = 86_400_000;
const YEAR = 365 * DAY;
/** A reporting anniversary is told within this long of it (the tidy-up runs every hour; a week leaves room for a gap). */
const ANNIVERSARY_WINDOW = 7 * DAY;

/** Whether this milestone was told to this person already. */
const toldAlready = async (userId: string, detail: string) => (await db.notification.count({ where: { userId, kind: "MILESTONE", detail } })) > 0;

async function celebrate(userId: string, detail: string, postId?: string): Promise<boolean> {
  if (await toldAlready(userId, detail)) return false;
  return notify({ userId, kind: "MILESTONE", detail, postId: postId ?? null });
}

/** After someone said they saw what a reporter reported: the first time anyone has, for any of their posts. */
export async function afterConfirmation(authorId: string, postId: string): Promise<boolean> {
  const saw = await db.vote.count({ where: { kind: "CORROBORATE", post: { authorId } } });
  if (saw !== 1) return false;
  return celebrate(authorId, "first-confirmation", postId);
}

/** After one of a reporter's posts became Verified: each of CONFIRMED_COUNTS, once. */
export async function afterVerified(authorId: string): Promise<boolean> {
  const confirmed = await db.post.count({ where: { authorId, parentId: null, removedAt: null, anonymous: false, status: "VERIFIED" } });
  if (!(CONFIRMED_COUNTS as readonly number[]).includes(confirmed)) return false;
  return celebrate(authorId, `confirmed-${confirmed}`);
}

/** Reporters whose first report was a whole number of years ago (within the last week): each year, once. */
export async function reportingAnniversaries(now = new Date(), years = 10): Promise<number> {
  let told = 0;
  for (let year = 1; year <= years; year += 1) {
    const from = new Date(now.getTime() - year * YEAR - ANNIVERSARY_WINDOW);
    const to = new Date(now.getTime() - year * YEAR);
    // (who reported in that week; then, of them, those whose very first report it was)
    const then = await db.post.findMany({ where: { parentId: null, asking: false, createdAt: { gte: from, lte: to } }, select: { authorId: true }, distinct: ["authorId"], take: 500 });
    for (const { authorId } of then) {
      const first = await db.post.findFirst({ where: { authorId, parentId: null, asking: false }, orderBy: { createdAt: "asc" }, select: { createdAt: true } });
      if (!first || first.createdAt < from || first.createdAt > to) continue;
      if (await celebrate(authorId, `year-${year}`)) told += 1;
    }
  }
  return told;
}
