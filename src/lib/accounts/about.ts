// "About this account" (the owner, 5 November 2026, as X and Instagram have it): on a profile, folded away, what can be
// known about who is behind an account, each thing saying who vouches for it: when it joined; WePeep's check mark and
// since when (lib/accounts/verified.ts); an official account; a website proved its own (lib/accounts/domain.ts); what it
// says it is; and how often its display name and its username changed (lib/accounts/handle.ts). And pronouns,
// as a person writes them, beside their name.
import { db } from "@/lib/db";
import { domainProved } from "@/lib/accounts/domain";
import { REPORTER_TYPE_WORDS } from "@/lib/accounts/record";

export const PRONOUNS_MAX = 30;

/** Pronouns as they are kept: one space between words, at most PRONOUNS_MAX characters; null when left empty. */
export const pronounsFrom = (raw: string): string | null => raw.replace(/\s+/g, " ").trim().slice(0, PRONOUNS_MAX) || null;

/** What saving a new display name adds to the count of changes: nothing for a first name, or the same one again. */
export async function nameChange(userId: string, displayName: string | null, now = new Date()): Promise<{ nameChanges?: { increment: number }; nameChangedAt?: Date }> {
  const before = await db.user.findUnique({ where: { id: userId }, select: { displayName: true } });
  if (!before?.displayName || before.displayName === displayName) return {};
  return { nameChanges: { increment: 1 }, nameChangedAt: now };
}

type Account = {
  createdAt: Date;
  role?: string;
  verifiedAs: string | null;
  verifiedAt: Date | null;
  officialAs: string | null;
  website: string | null;
  domainVerified: string | null;
  reporterType: string | null;
  nameChanges: number;
  nameChangedAt: Date | null;
  handleChanges?: number;
  handleChangedAt?: Date | null;
  phoneVerifiedAt?: Date | null;
};

const month = (date: Date) => date.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const day = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The one mark beside a name, and what it says: WePeep's check mark, for an account it confirmed or an official one. */
export const checkMarkOf = (account: { verifiedAs: string | null; officialAs: string | null }): string | null =>
  account.verifiedAs ?? (account.officialAs ? `Official: ${account.officialAs}` : null);

/** The lines of "About this account", in order, each saying who vouches for it. */
export function aboutLines(account: Account): string[] {
  const lines = [`Joined ${month(account.createdAt)}.`];
  if (account.role === "ADMIN") lines.push("Runs WePeep: an administrator.");
  else if (account.role === "MODERATOR") lines.push("A WePeep moderator.");
  if (account.verifiedAs) lines.push(`Verified by WePeep as ${account.verifiedAs}${account.verifiedAt ? `, since ${day(account.verifiedAt)}` : ""}.`);
  if (account.officialAs) lines.push(`An official account: ${account.officialAs}.`);
  if (account.phoneVerifiedAt) lines.push(`A verified person: confirmed a phone number on ${day(account.phoneVerifiedAt)}, which no other account has used (WePeep keeps only a fingerprint of it).`);
  if (domainProved(account)) lines.push(`Its website, ${account.domainVerified}, names this account in its own records.`);
  if (account.reporterType && account.reporterType in REPORTER_TYPE_WORDS) lines.push(`Says it is: ${REPORTER_TYPE_WORDS[account.reporterType as keyof typeof REPORTER_TYPE_WORDS]} (its own word, not checked).`);
  const times = (count: number) => (count === 1 ? "once" : `${count} times`);
  lines.push(account.nameChanges ? `Its display name changed ${times(account.nameChanges)}${account.nameChangedAt ? `, last on ${day(account.nameChangedAt)}` : ""}.` : "Its display name has never changed.");
  lines.push(account.handleChanges ? `Its username changed ${times(account.handleChanges)}${account.handleChangedAt ? `, last on ${day(account.handleChangedAt)}` : ""}.` : "Its username has never changed.");
  return lines;
}
