// Verified accounts (17 October 2026, from the owner's list of what other platforms have). A check mark beside a name
// means WePeep confirmed who runs the account, and says as what ("Reporter at the Star Tribune", "City of Saint
// Paul"). Only an administrator gives it or takes it away (the admin portal, admin/). Changing one's display name takes
// it away until it is confirmed again, so that a check mark never lends its weight to a new name.
import { db } from "@/lib/db";

/** How long what an account is verified as may be. */
export const VERIFIED_AS_MAX = 80;

/** Gives an account its check mark, as what it was confirmed to be; nothing written takes it away. What it says now. */
export async function setVerified(userId: string, as: string | null): Promise<string | null> {
  const said = (as ?? "").replace(/\s+/g, " ").trim().slice(0, VERIFIED_AS_MAX) || null;
  await db.user.update({ where: { id: userId }, data: { verifiedAs: said, verifiedAt: said ? new Date() : null } });
  return said;
}

/** A display name about to change: the check mark goes, until an administrator confirms the account again. Whether it went. */
export async function renamed(userId: string, displayName: string | null): Promise<boolean> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { displayName: true, verifiedAs: true } });
  if (!user?.verifiedAs || (user.displayName ?? null) === displayName) return false;
  await db.user.update({ where: { id: userId }, data: { verifiedAs: null, verifiedAt: null } });
  return true;
}

// Asking for one (the owner, 5 November 2026: "a way to ask for a check mark", as Meta Verified and X have). From
// Settings, Profile: what WePeep should confirm the account is (what the check mark would say) and how it can be
// checked (a staff page, a work address, a press card). It goes to the feedback inbox, which only an administrator reads
// (lib/site/feedback.ts, as a VERIFICATION), where they can give it, as asked or in their own words. One open at a time.

export class CheckMarkError extends Error {}
export const CHECK_HOW_MAX = 1000;

/** When an account last asked for a check mark that is still waiting, or null. */
export async function checkMarkAsked(userId: string): Promise<Date | null> {
  const open = await db.feedback.findFirst({ where: { userId, kind: "VERIFICATION", status: "NEW" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  return open?.createdAt ?? null;
}

/** Asks for a check mark. The first line of what is sent is what it would say; the rest, how to check. */
export async function askForCheckMark(userId: string, raw: { as: string; how: string }): Promise<void> {
  const as = raw.as.replace(/\s+/g, " ").trim();
  const how = raw.how.trim();
  if (as.length < 3) throw new CheckMarkError("Say what WePeep should confirm you are: \"Reporter at the Kelso Gazette\".");
  if (as.length > VERIFIED_AS_MAX) throw new CheckMarkError(`Keep what it would say to ${VERIFIED_AS_MAX} characters.`);
  if (how.length < 10) throw new CheckMarkError("Say how it can be checked: a staff page, a work email address, a press card.");
  if (how.length > CHECK_HOW_MAX) throw new CheckMarkError(`Keep how to check it to ${CHECK_HOW_MAX} characters.`);
  const user = await db.user.findUnique({ where: { id: userId }, select: { verifiedAs: true } });
  if (user?.verifiedAs) throw new CheckMarkError("Your account has its check mark.");
  if (await checkMarkAsked(userId)) throw new CheckMarkError("You have asked already: an administrator will look at it.");
  await db.feedback.create({ data: { userId, kind: "VERIFICATION", message: `${as}\n\n${how}`, page: "/settings" } });
}

/** What an asking says it would be: its first line. */
export const askedAs = (message: string): string => message.split("\n")[0].trim().slice(0, VERIFIED_AS_MAX);

/** An administrator gives the check mark an account asked for (as `as`), and it is told; the asking is dealt with. */
export async function giveAskedCheckMark(viewer: { id: string; role: string }, feedbackId: string, as: string): Promise<void> {
  if (viewer.role !== "ADMIN") throw new CheckMarkError("Only an administrator can do that.");
  const asked = await db.feedback.findUnique({ where: { id: feedbackId }, select: { kind: true, userId: true, status: true } });
  if (!asked || asked.kind !== "VERIFICATION" || !asked.userId) throw new CheckMarkError("That is not an account asking for a check mark.");
  const said = await setVerified(asked.userId, as);
  if (!said) throw new CheckMarkError("Say what the check mark says.");
  await db.feedback.update({ where: { id: feedbackId }, data: { status: "DONE", handledAt: new Date() } });
  const { notify } = await import("@/lib/notifications");
  await notify({ userId: asked.userId, kind: "ACCOUNT", detail: `Your account is verified: ${said}` });
}
