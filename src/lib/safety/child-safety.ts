// Child sexual abuse material (the owner, 13 November 2026, from the review of the app: "it must be reported to NCMEC,
// not just deleted"). US law has a service that learns of it report it to NCMEC's CyberTipline (18 U.S.C. 2258A) and
// keep it, out of reach, for a year (the REPORT Act, 2024). So a post taken down for it (CHILD_SAFETY):
//   - its files are written down here as they are (`keepForChildSafety`, in the same step as the take-down), and kept
//     until `keepUntil`: never served to anyone (app/media, the admin portal), never deleted with the account;
//   - it waits on the moderators' page until one of them has made the report at report.cybertip.org and written its
//     number here (`recordReportNumber`);
//   - what the public record says of it is only that it was taken down for child safety (CHILD_SAFETY_NOTE).
// Reporting it is a person's act, at NCMEC's own site: WePeep sends nothing anywhere by itself. Registering as a service
// provider with NCMEC, for its reporting tools, is the owner's.
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

/** How long the files are kept, in days (the REPORT Act: a year). */
export const KEEP_DAYS = 365;
/** NCMEC's CyberTipline, where a report is made. */
export const CYBERTIPLINE = "https://report.cybertip.org/";
/** What the public record says of such a take-down: nothing more. */
export const CHILD_SAFETY_NOTE = "Taken down for child safety, and reported as the law requires.";

export class ChildSafetyError extends Error {}

/** Writes down a post taken down for child safety: who posted it and its files, kept for KEEP_DAYS. */
export async function keepForChildSafety(tx: Prisma.TransactionClient, postId: string, moderatorId: string, now = new Date()): Promise<void> {
  const post = await tx.post.findUnique({ where: { id: postId }, select: { authorId: true, media: { select: { storageKey: true } } } });
  if (!post) return;
  const keepUntil = new Date(now.getTime() + KEEP_DAYS * 86_400_000);
  await tx.childSafetyReport.upsert({
    where: { postId },
    create: { postId, authorId: post.authorId, storageKeys: post.media.map((file) => file.storageKey), takenDownById: moderatorId, keepUntil },
    update: { storageKeys: post.media.map((file) => file.storageKey), keepUntil },
  });
}

/** The reports still to be made, the oldest first (the moderators' page). */
export function reportsToMake() {
  return db.childSafetyReport.findMany({ where: { reportNumber: null }, orderBy: { createdAt: "asc" }, take: 50, select: { id: true, postId: true, createdAt: true, keepUntil: true, storageKeys: true } });
}

/** A moderator writes down the CyberTipline's number for the report they made. */
export async function recordReportNumber(moderator: { id: string; role: string }, reportId: string, number: string, now = new Date()): Promise<void> {
  if (moderator.role !== "MODERATOR" && moderator.role !== "ADMIN") throw new ChildSafetyError("Only a moderator records a report.");
  const said = number.trim();
  if (!/^[A-Za-z0-9-]{4,40}$/.test(said)) throw new ChildSafetyError("Write the report number NCMEC gave, as it gave it.");
  const done = await db.childSafetyReport.updateMany({ where: { id: reportId, reportNumber: null }, data: { reportNumber: said, reportedAt: now } });
  if (!done.count) throw new ChildSafetyError("That report has been recorded already.");
}

/** Of these files, the ones kept for a report (never deleted, never served, until their time is up). */
export async function keptForChildSafety(storageKeys: readonly string[], now = new Date()): Promise<Set<string>> {
  if (storageKeys.length === 0) return new Set();
  const reports = await db.childSafetyReport.findMany({ where: { keepUntil: { gt: now }, storageKeys: { hasSome: [...storageKeys] } }, select: { storageKeys: true } });
  const wanted = new Set(storageKeys);
  return new Set(reports.flatMap((report) => report.storageKeys.filter((key) => wanted.has(key))));
}
