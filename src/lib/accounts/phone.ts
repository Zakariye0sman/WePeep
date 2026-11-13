// A verified person (the owner, 13 November 2026: "a 'verified person' mark"; and the phone verification set out in
// docs/plans/anti-gaming.md). Someone confirms a phone number with a code sent to it by text message; their account then
// says it is a verified person ("About this account", and on their profile). The number itself is never kept: only a
// fingerprint of it (keyed with the site's own secret), so that one phone cannot vouch for many accounts, and nothing about
// the number can be read back. It changes no score (that is the owner's to decide: docs/plans/anti-gaming.md).
//
// The code is sent and checked by Twilio Verify, which receives the number to do it. Off until the owner gives the site a
// Twilio account's keys (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID in the live settings); while it
// is on, the Privacy Policy says so.
import { createHmac } from "node:crypto";

import { db } from "@/lib/db";
import { LimitError, take } from "@/lib/moderation/limits";

const ACCOUNT = (process.env.TWILIO_ACCOUNT_SID ?? "").trim();
const TOKEN = (process.env.TWILIO_AUTH_TOKEN ?? "").trim();
const SERVICE = (process.env.TWILIO_VERIFY_SERVICE_SID ?? "").trim();

/** Whether confirming a phone is on: all three keys are set. */
export const phoneVerificationOn = Boolean(ACCOUNT && TOKEN && SERVICE);

export class PhoneError extends Error {}

/** A phone number as the world writes it ("+15551234567"): a US number may be written without +1. Null if it is not one. */
export function phoneNumber(typed: string): string | null {
  const digits = typed.replace(/[\s().-]/g, "");
  if (/^\+[1-9]\d{7,14}$/.test(digits)) return digits;
  if (/^\d{10}$/.test(digits)) return `+1${digits}`;
  if (/^1\d{10}$/.test(digits)) return `+${digits}`;
  return null;
}

/** The fingerprint kept of a number: the same number gives the same one, and it cannot be turned back into the number. */
export function phoneFingerprint(number: string): string {
  return createHmac("sha256", process.env.AUTH_SECRET ?? "wepeep-phone").update(`phone:${number}`).digest("hex");
}

async function twilio(path: "Verifications" | "VerificationCheck", form: Record<string, string>, fetcher: typeof fetch): Promise<{ status?: string } | null> {
  const answer = await fetcher(`https://verify.twilio.com/v2/Services/${SERVICE}/${path}`, {
    method: "POST",
    headers: { authorization: `Basic ${Buffer.from(`${ACCOUNT}:${TOKEN}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!answer?.ok) return null;
  return (await answer.json().catch(() => null)) as { status?: string } | null;
}

/** Sends a code to a number, for someone signed in. */
export async function sendPhoneCode(userId: string, typed: string, fetcher: typeof fetch = fetch): Promise<void> {
  if (!phoneVerificationOn) throw new PhoneError("Confirming a phone is not open yet.");
  const number = phoneNumber(typed);
  if (!number) throw new PhoneError("Write the number with its country code, like +1 555 123 4567.");
  try {
    take("phone", userId);
  } catch (error) {
    if (error instanceof LimitError) throw new PhoneError(error.message);
    throw error;
  }
  const used = await db.user.count({ where: { phoneFingerprint: phoneFingerprint(number), id: { not: userId } } });
  if (used) throw new PhoneError("That number confirms another account already. One phone vouches for one account.");
  if (!(await twilio("Verifications", { To: number, Channel: "sms" }, fetcher))) throw new PhoneError("The code could not be sent just now. Try again in a minute.");
}

/** Checks the code; on a match, the account is a verified person, and only the number's fingerprint is kept. */
export async function confirmPhoneCode(userId: string, typed: string, code: string, fetcher: typeof fetch = fetch, now = new Date()): Promise<void> {
  if (!phoneVerificationOn) throw new PhoneError("Confirming a phone is not open yet.");
  const number = phoneNumber(typed);
  if (!number || !/^\d{4,10}$/.test(code.trim())) throw new PhoneError("Write the code from the text message.");
  const checked = await twilio("VerificationCheck", { To: number, Code: code.trim() }, fetcher);
  if (checked?.status !== "approved") throw new PhoneError("That code is not right, or it has run out. Ask for a new one.");
  const fingerprint = phoneFingerprint(number);
  if (await db.user.count({ where: { phoneFingerprint: fingerprint, id: { not: userId } } })) throw new PhoneError("That number confirms another account already.");
  await db.user.update({ where: { id: userId }, data: { phoneFingerprint: fingerprint, phoneVerifiedAt: now } });
}

/** Takes the confirmation away (the person's own choice): the fingerprint goes with it. */
export async function forgetPhoneNumber(userId: string): Promise<void> {
  await db.user.update({ where: { id: userId }, data: { phoneFingerprint: null, phoneVerifiedAt: null } });
}
