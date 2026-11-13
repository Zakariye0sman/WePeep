// Knowing when the live site breaks (the owner, 13 November 2026, from the review of the app: "Error alerts: nothing
// tells you when the live site breaks"). Every error the server has while answering someone (instrumentation.ts,
// onRequestError) is counted here, one row for each kind (the same message on the same page), and the site's
// administrators are told of a new kind in the app and on their phones (SITE_ERROR), at most once an hour for each kind
// and TOLD_PER_DAY in a day, so that a broken page is heard of without a flood. Kept: the page's path without its query,
// the method, the message (cut short), and when: nothing of who it happened to.
import { createHash } from "node:crypto";

import { db } from "@/lib/db";
import { notify } from "@/lib/notifications";

/** The longest message kept. */
const MESSAGE_MAX = 300;
/** How often administrators are told of the same kind of error, at most. */
const TELL_EVERY_MS = 60 * 60_000;
/** How many times administrators are told of errors in a day, at most. */
export const TOLD_PER_DAY = 10;

export type ServerError = { message: string; path: string; method: string; kind: string };

/** The page an error happened on, without what followed "?" (a search, a token) or "#". */
export const pagePath = (path: string) => (path.split(/[?#]/)[0] || "/").slice(0, 200);

/** Counts an error, and tells administrators of a new kind. Never throws: an error here must not make another. */
export async function recordServerError(error: ServerError, now = new Date()): Promise<void> {
  try {
    const message = error.message.replace(/\s+/g, " ").trim().slice(0, MESSAGE_MAX) || "An error with no message";
    const path = pagePath(error.path);
    const key = createHash("sha256").update(`${error.kind} ${path} ${message}`).digest("hex").slice(0, 32);
    const row = await db.siteError.upsert({
      where: { key },
      create: { key, message, path, method: error.method.slice(0, 10), kind: error.kind.slice(0, 20), firstAt: now, lastAt: now },
      update: { count: { increment: 1 }, lastAt: now },
      select: { id: true, count: true, toldAt: true },
    });
    if (row.toldAt && now.getTime() - row.toldAt.getTime() < TELL_EVERY_MS) return;
    const dayAgo = new Date(now.getTime() - 24 * 60 * 60_000);
    if ((await db.siteError.count({ where: { toldAt: { gte: dayAgo } } })) >= TOLD_PER_DAY) return;
    await db.siteError.update({ where: { id: row.id }, data: { toldAt: now } });
    const admins = await db.user.findMany({ where: { role: "ADMIN" }, select: { id: true } });
    const detail = `${path}: ${message}${row.count > 1 ? ` (${row.count} times)` : ""}`.slice(0, 280);
    for (const admin of admins) await notify({ userId: admin.id, kind: "SITE_ERROR", detail });
  } catch (failed) {
    console.error("an error could not be counted", failed);
  }
}

/** The kinds of error seen lately, the latest first (for administrators: app/moderation). */
export function recentErrors(take = 20) {
  return db.siteError.findMany({ orderBy: { lastAt: "desc" }, take, select: { id: true, message: true, path: true, method: true, kind: true, count: true, firstAt: true, lastAt: true } });
}
