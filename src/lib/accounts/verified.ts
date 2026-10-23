// Verified accounts (17 October 2026, from the owner's list of what other platforms have). A check mark beside a name
// means Prosophic confirmed who runs the account, and says as what ("Reporter at the Star Tribune", "City of Saint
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
