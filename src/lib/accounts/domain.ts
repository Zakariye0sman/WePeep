// A website proved to be an account's own (the owner's list, 5 November 2026: "Outlets verified by website domain"):
// for a newsroom or an organisation, the surest sign that an account is who it says is that its website says so. The
// account is given a record to add to the website's DNS (a TXT record at _wepeop.<its name>, holding `domainToken`);
// once it is found there, the profile shows the website's name with a check mark (User.domainVerified). Only someone
// who runs the website can add a record to it. It says nothing more than that: WePeep's own check mark, given by an
// administrator who confirmed who runs an account (lib/accounts/verified.ts), is a separate thing.
//
// Changing the profile's link takes the proof away until the new website is proved (app/actions.ts). Nothing is
// looked up on its own: only when the account asks, as often as Settings allows.
import { randomBytes } from "node:crypto";
import { resolveTxt } from "node:dns/promises";

import { db } from "@/lib/db";
import { hostOf } from "@/lib/site/text";

/** What a TXT record looks like to this: a list of strings, joined (as DNS splits a long one). */
export type TxtLookup = (name: string) => Promise<string[][]>;

export const RECORD_PREFIX = "wepeop-verify=";

/** Where the record goes, for a website's address: _wepeop.example.org (never "www."). */
export const recordName = (website: string): string | null => {
  const host = hostOf(website);
  return host ? `_wepeop.${host}` : null;
};

/** Whether the profile's link is the website that was proved. */
export const domainProved = (person: { website: string | null; domainVerified: string | null }): boolean =>
  Boolean(person.website && person.domainVerified && hostOf(person.website) === person.domainVerified);

/** The record to add: made the first time it is asked for, and the same after (one per account, whatever the website). */
export async function domainRecord(userId: string): Promise<string> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { domainToken: true } });
  if (user.domainToken) return `${RECORD_PREFIX}${user.domainToken}`;
  const token = randomBytes(12).toString("base64url");
  await db.user.update({ where: { id: userId }, data: { domainToken: token } });
  return `${RECORD_PREFIX}${token}`;
}

/** After the profile's link is saved: a website proved before stops being so, unless the link is still to it. */
export async function keepProofFor(userId: string, website: string | null): Promise<void> {
  const host = website ? hostOf(website) : null;
  await db.user.updateMany({ where: { id: userId, domainVerified: { not: null }, NOT: { domainVerified: host ?? "" } }, data: { domainVerified: null } });
}

export class DomainError extends Error {}

/** Looks for the record on the profile's website; the website's name once it is found. */
export async function proveDomain(userId: string, lookup: TxtLookup = resolveTxt): Promise<string> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { website: true, domainToken: true } });
  const host = user.website ? hostOf(user.website) : null;
  if (!user.website || !host) throw new DomainError("Add your website's link to your profile first.");
  if (!user.domainToken) throw new DomainError("Get the record to add first.");
  const records = await lookup(recordName(user.website)!).catch(() => [] as string[][]);
  if (!records.some((parts) => parts.join("").trim() === `${RECORD_PREFIX}${user.domainToken}`)) {
    throw new DomainError(`The record is not on ${host} yet. A change to a website's DNS can take up to an hour to be seen.`);
  }
  await db.user.update({ where: { id: userId }, data: { domainVerified: host } });
  return host;
}
