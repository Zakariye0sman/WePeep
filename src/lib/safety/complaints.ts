// Complaints about a post from someone it concerns, apart from reports of rule-breaking (the owner's spec, 29 October
// 2026: "For people shown in footage: request blur or removal, and right of reply for people or organizations named in
// a report"; "Defamation and privacy complaint flow, separate from regular reports").
//
// Anyone may make one, with or without an account: their name, a way to answer them (an email address, seen by
// moderators only) and what is wrong. A moderator decides it, saying what was done; the person reads the outcome at the
// complaint's own address (unguessable, given to them when they send it). What a moderator can do:
// - cover the post's pictures and videos as upsetting, or ask its reporter to blur someone (the reporter is told);
// - publish a right of reply: what the person or organisation named wants said, shown on the post under its Context;
// - take the post down under one of the rules (lib/moderation/removal-reasons.ts), from the moderation page as any
//   take-down. Whether privacy or defamation law asks for more in a given country is for the owner, with a lawyer, to
//   set out (docs/decisions/news-app-spec.md).
//
// Since 13 November 2026 (the owner, from the review of the app), two kinds the law sets the rules of:
// - an intimate image shared without consent (the TAKE IT DOWN Act): it must be dealt with within 48 hours of the
//   request (`dueAt`, first on the moderators' page); upheld, the post is taken down (INTIMATE_IMAGE);
// - a copyright notice (DMCA, 17 U.S.C. 512(c)(3)): it counts only with its statements (`statements`: the work, how
//   to reach its sender, good faith, accuracy under penalty of perjury, a signature); upheld, the post is taken down
//   (COPYRIGHT). Its reporter may answer with a counter-notice (512(g), `fileCounterNotice`), and the post goes back up
//   ten to fourteen working days later (`dueAt`) unless the notice's sender has gone to court. How many of a reporter's
//   posts came down on notices in the last year is shown to moderators (`copyrightStrikes`), for the Terms' rule on
//   repeat infringers.
import type { ComplaintKind } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { restorePost, takeDown } from "@/lib/moderation";
import { notify } from "@/lib/notifications";

export class ComplaintError extends Error {}

/** The kinds anyone may send about a post (a counter-notice is its reporter's: `fileCounterNotice`). */
export const COMPLAINT_KINDS: { kind: ComplaintKind; words: string; hint: string }[] = [
  { kind: "SHOWN_IN_IT", words: "I am shown in it", hint: "You are in its pictures or video and want to be blurred, or the post taken down." },
  { kind: "INTIMATE_IMAGE", words: "It shows me intimately, without my consent", hint: "A nude, sexual or intimate picture or video of you, real or made with AI. It is taken down within 48 hours of your asking." },
  { kind: "PRIVACY", words: "It shares private things about me", hint: "Where you live, your phone number, your health, your family: details that are not public." },
  { kind: "DEFAMATION", words: "It says false things about me", hint: "It names you or your organisation and says something untrue that harms your reputation." },
  { kind: "RIGHT_OF_REPLY", words: "I want to reply to it", hint: "It names you or your organisation, and you want your side shown with it." },
  { kind: "COPYRIGHT", words: "It uses my work without my permission", hint: "A photo, video or writing you own the rights to. A copyright notice needs the statements at the end of this form." },
];
/** What moderators call a counter-notice (it is never offered on the form anyone may send). */
export const COUNTER_NOTICE_WORDS = "A counter-notice from its reporter";

export const DETAILS_MAX = 2000;
export const REPLY_MAX = 1000;
/** How long an intimate image may wait: the TAKE IT DOWN Act's 48 hours. */
export const INTIMATE_IMAGE_HOURS = 48;
/** How long after a counter-notice a post may go back up: the law's ten to fourteen working days, as fourteen days. */
export const COUNTER_NOTICE_DAYS = 14;
/** The window the Terms' rule on repeat infringers counts over. */
export const STRIKE_DAYS = 365;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HOUR = 3_600_000;

/** A copyright notice's statements (512(c)(3)), and a counter-notice's (512(g)(3)), as the forms ask for them. */
export type Statements = { work?: string; address?: string; goodFaith?: boolean; accurate?: boolean; consent?: boolean; signature?: string };

function noticeStatements(raw: Statements | null | undefined, counter: boolean): Statements {
  const said = raw ?? {};
  const address = (said.address ?? "").trim().slice(0, 300);
  const signature = (said.signature ?? "").trim().slice(0, 120);
  const work = (said.work ?? "").trim().slice(0, 1000);
  if (!counter && work.length < 5) throw new ComplaintError("Say what the work is: its title, or where the original is.");
  if (address.length < 5) throw new ComplaintError("Give a postal address or a phone number as well as the email address.");
  if (!said.goodFaith) throw new ComplaintError(counter ? "Say that you believe in good faith it was taken down by mistake, or misidentified." : "Say that you believe in good faith the use is not allowed.");
  if (!said.accurate) throw new ComplaintError("Say, under penalty of perjury, that what you have written is accurate.");
  if (counter && !said.consent) throw new ComplaintError("Accept the court and the service the counter-notice names: the law asks for it.");
  if (signature.length < 2) throw new ComplaintError("Sign it: type your full name.");
  return { ...(counter ? {} : { work }), address, goodFaith: true, accurate: true, ...(counter ? { consent: true } : {}), signature };
}

export async function fileComplaint(input: { postId: string; kind: string; name: string; contact: string; details: string; replyText?: string | null; statements?: Statements | null }, now = new Date()): Promise<string> {
  const kind = COMPLAINT_KINDS.find((one) => one.kind === input.kind)?.kind;
  if (!kind) throw new ComplaintError("Choose what the complaint is about.");
  const post = await db.post.findUnique({ where: { id: input.postId }, select: { removedAt: true } });
  if (!post || post.removedAt) throw new ComplaintError("That post is no longer up.");
  const name = input.name.trim().slice(0, 120);
  const contact = input.contact.trim().slice(0, 200);
  const details = input.details.trim();
  if (!name) throw new ComplaintError("Say who you are (a name, or your organisation's).");
  if (!EMAIL.test(contact)) throw new ComplaintError("Give an email address a moderator can answer you at.");
  if (details.length < 10) throw new ComplaintError("Say what is wrong, in a sentence or two.");
  if (details.length > DETAILS_MAX) throw new ComplaintError(`Keep it under ${DETAILS_MAX} characters.`);
  const replyText = kind === "RIGHT_OF_REPLY" ? (input.replyText ?? "").trim() : "";
  if (kind === "RIGHT_OF_REPLY" && replyText.length < 10) throw new ComplaintError("Write the reply you want shown with the post.");
  if (replyText.length > REPLY_MAX) throw new ComplaintError(`Keep the reply under ${REPLY_MAX} characters.`);
  const statements = kind === "COPYRIGHT" ? noticeStatements(input.statements, false) : null;
  const dueAt = kind === "INTIMATE_IMAGE" ? new Date(now.getTime() + INTIMATE_IMAGE_HOURS * HOUR) : null;
  // (a flood from one address is slowed by the route that takes it: app/api/complaints)
  const made = await db.complaint.create({ data: { postId: input.postId, kind, name, contact, details, replyText: replyText || null, dueAt, ...(statements ? { statements } : {}) }, select: { id: true } });
  return made.id;
}

/**
 * A reporter's counter-notice, on their own post taken down on a copyright notice: it goes back up COUNTER_NOTICE_DAYS
 * later (a moderator puts it back), unless the notice's sender has said they have gone to court.
 */
export async function fileCounterNotice(userId: string, input: { postId: string; name: string; details: string; statements?: Statements | null }, now = new Date()): Promise<string> {
  const post = await db.post.findUnique({ where: { id: input.postId }, select: { authorId: true, removalReason: true, author: { select: { email: true } } } });
  if (!post || post.authorId !== userId || post.removalReason !== "COPYRIGHT") throw new ComplaintError("A counter-notice is for your own post taken down on a copyright notice.");
  if (await db.complaint.count({ where: { postId: input.postId, kind: "COUNTER_NOTICE", status: "OPEN" } })) throw new ComplaintError("Your counter-notice is with the moderators already.");
  const name = input.name.trim().slice(0, 120);
  const details = input.details.trim();
  if (name.length < 2) throw new ComplaintError("Give your full name.");
  if (details.length < 10) throw new ComplaintError("Say why it was taken down by mistake, in a sentence or two.");
  if (details.length > DETAILS_MAX) throw new ComplaintError(`Keep it under ${DETAILS_MAX} characters.`);
  const statements = noticeStatements(input.statements, true);
  const made = await db.complaint.create({
    data: { postId: input.postId, kind: "COUNTER_NOTICE", name, contact: post.author.email ?? "", details, statements, dueAt: new Date(now.getTime() + COUNTER_NOTICE_DAYS * 24 * HOUR) },
    select: { id: true },
  });
  return made.id;
}

/** How many of a reporter's posts came down on copyright notices in the last STRIKE_DAYS. */
export function copyrightStrikes(authorId: string, now = new Date()) {
  return db.post.count({ where: { authorId, removalReason: "COPYRIGHT", removedAt: { gte: new Date(now.getTime() - STRIKE_DAYS * 24 * HOUR) } } });
}

export type Outcome = { done: boolean; decision: string; cover?: boolean; askBlur?: boolean; publishReply?: boolean };

/** A moderator decides a complaint. */
export async function decideComplaint(moderatorId: string, complaintId: string, outcome: Outcome, now = new Date()): Promise<void> {
  const moderator = await db.user.findUnique({ where: { id: moderatorId }, select: { role: true } });
  if (moderator?.role !== "MODERATOR" && moderator?.role !== "ADMIN") throw new ComplaintError("Only a moderator decides complaints.");
  const complaint = await db.complaint.findUnique({ where: { id: complaintId }, select: { status: true, kind: true, postId: true, dueAt: true, post: { select: { authorId: true, removedAt: true } } } });
  if (!complaint || complaint.status !== "OPEN") throw new ComplaintError("That complaint has been decided already.");
  const decision = outcome.decision.trim();
  if (decision.length < 5) throw new ComplaintError("Say what was done, in a sentence: the person who complained reads it.");
  // (the kinds the law sets: an image or a notice upheld takes the post down; a counter-notice upheld, when its days are
  // over, puts it back up. The decision is public with it, so it says why in a sentence or two)
  const takesDown = complaint.kind === "INTIMATE_IMAGE" || complaint.kind === "COPYRIGHT";
  if (outcome.done && (takesDown || complaint.kind === "COUNTER_NOTICE") && decision.length < 10) throw new ComplaintError("Say why, in a sentence or two: the decision is public.");
  if (outcome.done && complaint.kind === "COUNTER_NOTICE" && complaint.dueAt && complaint.dueAt > now) {
    throw new ComplaintError(`It may go back up from ${complaint.dueAt.toISOString().slice(0, 10)}, unless the notice's sender says they have gone to court.`);
  }
  if (outcome.done && takesDown && !complaint.post.removedAt) {
    await takeDown({ id: moderatorId, role: moderator.role }, { postId: complaint.postId, kind: complaint.kind, resolution: decision });
  }
  if (outcome.done && complaint.kind === "COUNTER_NOTICE" && complaint.post.removedAt) {
    await restorePost({ id: moderatorId, role: moderator.role }, { postId: complaint.postId, resolution: decision });
  }
  const published = Boolean(outcome.done && outcome.publishReply && complaint.kind === "RIGHT_OF_REPLY");
  await db.complaint.update({
    where: { id: complaintId },
    // (a reply not published is not kept to be shown)
    data: { status: outcome.done ? "DONE" : "DECLINED", decision: decision.slice(0, 1000), decidedById: moderatorId, decidedAt: now, ...(complaint.kind === "RIGHT_OF_REPLY" && !published ? { replyText: null } : {}) },
  });
  if (outcome.done && outcome.cover) await db.post.update({ where: { id: complaint.postId }, data: { sensitive: true } });
  if (outcome.done && outcome.askBlur) await notify({ userId: complaint.post.authorId, kind: "BLUR_ASKED", postId: complaint.postId });
}

/** Rights of reply published on a post, the oldest first. */
export function repliesOn(postId: string) {
  return db.complaint.findMany({
    where: { postId, kind: "RIGHT_OF_REPLY", status: "DONE", replyText: { not: null } },
    orderBy: { decidedAt: "asc" },
    select: { id: true, name: true, replyText: true, decidedAt: true },
  });
}
