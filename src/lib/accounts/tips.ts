// A tip line to newsrooms (the owner's list, 5 November 2026: "A secure tip line to newsrooms"). A news outlet's
// profile (an account that says it is one: Settings, Profile) has "Send a tip": what someone knows, and, only if they
// choose, a way to reach them. Who sent it is not kept: a tip has no account, no address and no device on it (Tip),
// whether or not the sender was signed in, so it cannot be traced back through WePeop. The outlet and its editors
// read it on its team page (/you/team/<outlet>#tips) and are told one came (TIP_RECEIVED); nobody else can.
//
// Said plainly where it is sent: it is not end-to-end encrypted. It travels by https and WePeop's server can read it,
// so someone in danger should use a newsroom's own secure channel. A tip is deleted TIP_DAYS after it came (the hourly
// tidy-up, lib/site/housekeeping.ts), or sooner by the outlet.
//
// The brakes (lib/moderation/limits.ts, "tip"): a few an hour from one account or one connection. The counts live in
// memory only, as all of those counts do: a list of who sent what to whom is exactly what must not exist.
import { db } from "@/lib/db";
import { notify } from "@/lib/notifications";

export const TIP_MIN = 20;
export const TIP_MAX = 4000;
export const TIP_CONTACT_MAX = 200;
/** How long a tip is kept. */
export const TIP_DAYS = 30;

export class TipError extends Error {}

/** Whether an account takes tips: a news outlet's (lib/accounts/teams.ts). */
export const takesTips = (account: { reporterType: string | null }): boolean => account.reporterType === "OUTLET";

/** Sends a tip to an outlet. Nothing about the sender is passed in, and nothing is kept. */
export async function sendTip(outletUsername: string, raw: { body: string; contact?: string | null }): Promise<void> {
  const body = raw.body.trim();
  const contact = (raw.contact ?? "").trim();
  if (body.length < TIP_MIN) throw new TipError(`Say a little more: at least ${TIP_MIN} characters.`);
  if (body.length > TIP_MAX) throw new TipError(`Keep it to ${TIP_MAX} characters.`);
  if (contact.length > TIP_CONTACT_MAX) throw new TipError(`Keep the way to reach you to ${TIP_CONTACT_MAX} characters.`);
  const outlet = await db.user.findFirst({ where: { username: outletUsername.toLowerCase(), pausedAt: null }, select: { id: true, username: true, reporterType: true } });
  if (!outlet || !takesTips(outlet)) throw new TipError("That account does not take tips.");
  await db.tip.create({ data: { outletId: outlet.id, body, contact: contact || null } });
  // (the outlet and its editors are told one came, for which outlet: never what it says, nor who sent it)
  const editors = await db.teamMember.findMany({ where: { outletId: outlet.id, role: "EDITOR", acceptedAt: { not: null } }, select: { userId: true } });
  for (const userId of [outlet.id, ...editors.map((one) => one.userId)]) await notify({ userId, kind: "TIP_RECEIVED", detail: outlet.username });
}

/** The tips an outlet has, the newest first, for its own account and its editors (the team page decides who). */
export function tipsFor(outletId: string) {
  return db.tip.findMany({ where: { outletId }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, body: true, contact: true, createdAt: true, readAt: true } });
}

/** Marks an outlet's unread tips read, when its team page shows them. */
export async function markTipsRead(outletId: string, now = new Date()): Promise<void> {
  await db.tip.updateMany({ where: { outletId, readAt: null }, data: { readAt: now } });
}

/** Deletes a tip, for the outlet or one of its editors (the action checks which they are). */
export async function deleteTip(outletId: string, tipId: string): Promise<void> {
  await db.tip.deleteMany({ where: { id: tipId, outletId } });
}

/** The hourly tidy-up's part (lib/site/housekeeping.ts): no tip is kept longer than TIP_DAYS. Returns how many went. */
export async function forgetOldTips(now = new Date()): Promise<number> {
  return (await db.tip.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - TIP_DAYS * 86_400_000) } } })).count;
}
