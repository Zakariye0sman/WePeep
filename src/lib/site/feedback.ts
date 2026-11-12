// Feedback: what people tell those who run WePeep. What is broken, what is missing, what they would change.
//
// It is private. Nothing sent here is shown on the site, and only an administrator reads it (not moderators: it is
// not part of moderating, and people write things here they would not write in public). It is not the way to report
// a post or a person: that is the Report link on the post, which goes on the public record.
//
// Anyone can send it, signed in or not: someone who cannot sign in has the most reason to. A visitor may leave an
// address to be answered at; nothing else is kept about them (no IP address, nothing about their device).
import { db } from "@/lib/db";

export const FEEDBACK_KINDS = ["PROBLEM", "IDEA", "PRAISE", "OTHER"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export const FEEDBACK_KIND_LABEL: Record<FeedbackKind, string> = {
  PROBLEM: "Something is not working",
  IDEA: "An idea",
  PRAISE: "Something I like",
  OTHER: "Something else",
};

export const FEEDBACK_MAX = 3000;
/** What one signed-in person may send in a day. */
export const FEEDBACK_PER_DAY = 10;
/** What visitors, all together, may send in an hour: a brake on a flood, since a visitor cannot be told from another. */
export const VISITOR_FEEDBACK_PER_HOUR = 60;
/** Feedback that has been dealt with is deleted this long afterwards; any feedback, this long after it was sent. */
export const HANDLED_FEEDBACK_KEPT_DAYS = 90;
export const FEEDBACK_KEPT_DAYS = 365;

/** A sentence the person can act on (shown next to the form). */
export class FeedbackError extends Error {}

type Reader = { id: string; role: "USER" | "MODERATOR" | "ADMIN" };
const mayRead = (viewer: Reader | null): viewer is Reader => viewer?.role === "ADMIN";

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

/** The page someone was on, as a path of this site and nothing else; null for anything that is not one. */
export function pageOf(value: string | null | undefined, origin?: string): string | null {
  if (!value) return null;
  let path = value.trim();
  if (origin && path.startsWith(`${origin}/`)) path = path.slice(origin.length);
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\") || /\p{Cc}/u.test(path)) return null;
  // (the address alone: what comes after "?" can hold what someone searched for, or a sign-in link's code)
  path = path.split(/[?#]/)[0];
  return path === "/feedback" ? null : path.slice(0, 200);
}

export type FeedbackInput = { kind: string; message: string; page?: string | null; fromApp?: boolean; replyTo?: string; trap?: string };

/**
 * Keeps a piece of feedback. `viewerId`: who is signed in, or null for a visitor. Returns false when it was quietly
 * dropped: the form has a field no person sees or fills, and something that fills it is a program.
 */
export async function sendFeedback(viewerId: string | null, input: FeedbackInput, now = new Date()): Promise<boolean> {
  if ((input.trap ?? "").trim()) return false;
  const kind = FEEDBACK_KINDS.find((known) => known === input.kind);
  if (!kind) throw new FeedbackError("Choose what kind of feedback this is.");
  const message = input.message.replace(/\r\n/g, "\n").trim();
  if (message.length < 5) throw new FeedbackError("Write a little more, so we can understand it.");
  if (message.length > FEEDBACK_MAX) throw new FeedbackError(`That is too long: the limit is ${FEEDBACK_MAX} characters.`);
  const replyTo = viewerId ? null : (input.replyTo ?? "").trim().toLowerCase() || null;
  if (replyTo && !EMAIL.test(replyTo)) throw new FeedbackError("That email address does not look right. Leave it empty if you do not want an answer.");

  if (viewerId) {
    const today = await db.feedback.count({ where: { userId: viewerId, createdAt: { gt: new Date(now.getTime() - 86_400_000) } } });
    if (today >= FEEDBACK_PER_DAY) throw new FeedbackError("You have sent a lot of feedback today. Thank you. Please send more tomorrow.");
  } else {
    const lastHour = await db.feedback.count({ where: { userId: null, createdAt: { gt: new Date(now.getTime() - 3_600_000) } } });
    if (lastHour >= VISITOR_FEEDBACK_PER_HOUR) throw new FeedbackError("A lot of feedback is arriving just now. Please try again in an hour, or sign in and send it.");
  }

  await db.feedback.create({ data: { userId: viewerId, kind, message, page: pageOf(input.page), fromApp: Boolean(input.fromApp), replyTo, createdAt: now } });
  return true;
}

/** How much feedback is waiting to be read. Nothing, for anyone who may not read it. */
export async function newFeedbackCount(viewer: Reader | null): Promise<number> {
  return mayRead(viewer) ? db.feedback.count({ where: { status: "NEW" } }) : 0;
}

/** The feedback, newest first: what is waiting, or what has been dealt with. Null for anyone who may not read it. */
export async function feedbackInbox(viewer: Reader | null, show: "new" | "done" = "new") {
  if (!mayRead(viewer)) return null;
  return db.feedback.findMany({
    where: { status: show === "done" ? "DONE" : "NEW" },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, kind: true, message: true, page: true, fromApp: true, replyTo: true, status: true, createdAt: true, handledAt: true, user: { select: { username: true, verifiedAs: true } } },
  });
}

/** Marks a piece of feedback as dealt with (or not, after all), or deletes it. Administrators only. */
export async function handleFeedback(viewer: Reader | null, id: string, what: "done" | "reopen" | "delete", now = new Date()): Promise<void> {
  if (!mayRead(viewer)) throw new FeedbackError("Only an administrator can do that.");
  if (what === "delete") await db.feedback.deleteMany({ where: { id } });
  else await db.feedback.updateMany({ where: { id }, data: what === "done" ? { status: "DONE", handledAt: now } : { status: "NEW", handledAt: null } });
}

/** The hourly tidy-up's part (lib/site/housekeeping.ts): feedback is not kept for ever. Returns how much went. */
export async function forgetOldFeedback(now = new Date()): Promise<number> {
  const gone = await db.feedback.deleteMany({
    where: {
      OR: [
        { status: "DONE", handledAt: { lt: new Date(now.getTime() - HANDLED_FEEDBACK_KEPT_DAYS * 86_400_000) } },
        { createdAt: { lt: new Date(now.getTime() - FEEDBACK_KEPT_DAYS * 86_400_000) } },
      ],
    },
  });
  return gone.count;
}
