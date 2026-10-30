// Complaints about a post from someone it concerns, apart from reports of rule-breaking (the owner's spec, 29 October
// 2026: "For people shown in footage: request blur or removal, and right of reply for people or organizations named in
// a report"; "Defamation and privacy complaint flow, separate from regular reports").
//
// Anyone may make one, with or without an account: their name, a way to answer them (an email address, seen by
// moderators only) and what is wrong. A moderator decides it, saying what was done; the person reads the outcome at the
// complaint's own address (unguessable, given to them when they send it). What a moderator can do:
// - cover the post's pictures and videos as upsetting, or ask its reporter to blur someone (the reporter is told);
// - publish a right of reply: what the person or organisation named wants said, shown on the post under its Context;
// - take the post down, only for one of the four rules (doxxing is one: lib/moderation/removal-reasons.ts), from the
//   moderation page as any take-down. Whether privacy or defamation law asks for more in a given country is for the
//   owner, with a lawyer, to set out (docs/decisions/news-app-spec.md).
import { db } from "@/lib/db";
import { notify } from "@/lib/notifications";
import type { ComplaintKind } from "@/generated/prisma/client";

export class ComplaintError extends Error {}

export const COMPLAINT_KINDS: { kind: ComplaintKind; words: string; hint: string }[] = [
  { kind: "SHOWN_IN_IT", words: "I am shown in it", hint: "You are in its pictures or video and want to be blurred, or the post taken down." },
  { kind: "PRIVACY", words: "It shares private things about me", hint: "Where you live, your phone number, your health, your family: details that are not public." },
  { kind: "DEFAMATION", words: "It says false things about me", hint: "It names you or your organisation and says something untrue that harms your reputation." },
  { kind: "RIGHT_OF_REPLY", words: "I want to reply to it", hint: "It names you or your organisation, and you want your side shown with it." },
];

export const DETAILS_MAX = 2000;
export const REPLY_MAX = 1000;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function fileComplaint(input: { postId: string; kind: string; name: string; contact: string; details: string; replyText?: string | null }): Promise<string> {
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
  // (a flood from one address is slowed by the route that takes it: app/api/complaints)
  const made = await db.complaint.create({ data: { postId: input.postId, kind, name, contact, details, replyText: replyText || null }, select: { id: true } });
  return made.id;
}

export type Outcome = { done: boolean; decision: string; cover?: boolean; askBlur?: boolean; publishReply?: boolean };

/** A moderator decides a complaint. */
export async function decideComplaint(moderatorId: string, complaintId: string, outcome: Outcome): Promise<void> {
  const moderator = await db.user.findUnique({ where: { id: moderatorId }, select: { role: true } });
  if (moderator?.role !== "MODERATOR" && moderator?.role !== "ADMIN") throw new ComplaintError("Only a moderator decides complaints.");
  const complaint = await db.complaint.findUnique({ where: { id: complaintId }, select: { status: true, kind: true, postId: true, post: { select: { authorId: true } } } });
  if (!complaint || complaint.status !== "OPEN") throw new ComplaintError("That complaint has been decided already.");
  const decision = outcome.decision.trim();
  if (decision.length < 5) throw new ComplaintError("Say what was done, in a sentence: the person who complained reads it.");
  const published = Boolean(outcome.done && outcome.publishReply && complaint.kind === "RIGHT_OF_REPLY");
  await db.complaint.update({
    where: { id: complaintId },
    // (a reply not published is not kept to be shown)
    data: { status: outcome.done ? "DONE" : "DECLINED", decision: decision.slice(0, 1000), decidedById: moderatorId, decidedAt: new Date(), ...(complaint.kind === "RIGHT_OF_REPLY" && !published ? { replyText: null } : {}) },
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
