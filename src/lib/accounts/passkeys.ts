// Passkeys (the owner's spec, 29 October 2026: "Sign in with Apple and Google, and passkeys"; "Two-factor authentication,
// passkeys, login alerts, active sessions"). A passkey signs someone in with their phone's fingerprint, face or PIN,
// instead of an emailed link. Its private key never leaves the phone or their password manager: only the public key is
// kept here, and no attestation is asked for, so nothing about the device is learned.
//
// This is not Auth.js's own Passkey provider. That one is experimental, it lets someone signed out register a passkey
// with an address not yet on Prosophic that they never proved is theirs (whoever really owns the address would later
// sign in to an account with a stranger's passkey on it), and it answers differently for an address that has an account,
// which says who is here. So: a passkey only ever joins an account that is signed in, and signing in names no address.
//
// A passkey outlasts "Sign out everywhere", so adding one needs a sign-in made in the last PASSKEY_FRESH_MINUTES:
// someone holding a phone left signed in cannot give themselves a way back in. Adding or removing one is always told.
// A session made here is the same row Auth.js makes, so it is listed, ended and signed out of like any other.
import { randomBytes } from "node:crypto";

import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";

import { db } from "@/lib/db";
import { notify } from "@/lib/notifications";
import { SESSION_DAYS } from "@/lib/site";
import { siteBase } from "@/lib/site/share";

export const PASSKEYS_MAX = 10;
export const PASSKEY_NAME_MAX = 40;
/** How recent a sign-in must be for a passkey to be added. */
export const PASSKEY_FRESH_MINUTES = 30;
/** How long a question to a passkey may wait for its answer. */
export const PASSKEY_CHALLENGE_MINUTES = 5;

const TRY_AGAIN = "That took too long, or was already used. Please try again.";
const NOT_CHECKED = "That passkey could not be checked. Please try again.";

export class PasskeyError extends Error {}

/** Who the passkey is for: the site's own address, never one a request claims. Passkeys belong to that address. */
function relyingParty() {
  const site = siteBase();
  return { id: site.hostname, origin: site.origin, name: "Prosophic" };
}

/** Keeps a question for its answer. */
async function ask(challenge: string, userId: string | null, now: Date) {
  const expires = new Date(now.getTime() + PASSKEY_CHALLENGE_MINUTES * 60_000);
  const { id } = await db.passkeyChallenge.create({ data: { challenge, userId, expires }, select: { id: true } });
  return { challengeId: id, expires };
}

/** Takes a question back for its answer: once, whatever comes of it, and only for whom it was asked. */
async function takeChallenge(id: string | null | undefined, userId: string | null, now: Date): Promise<string> {
  const row = id ? await db.passkeyChallenge.findUnique({ where: { id }, select: { challenge: true, userId: true, expires: true } }) : null;
  const taken = row ? (await db.passkeyChallenge.deleteMany({ where: { id: id! } })).count : 0;
  if (!row || !taken || row.userId !== userId || row.expires <= now) throw new PasskeyError(TRY_AGAIN);
  return row.challenge;
}

/** Whether this sign-in is theirs and recent enough to add a passkey. */
export async function signedInJustNow(userId: string, sessionToken: string | null, now = new Date()): Promise<boolean> {
  const session = sessionToken ? await db.session.findUnique({ where: { sessionToken }, select: { userId: true, createdAt: true } }) : null;
  return Boolean(session && session.userId === userId && now.getTime() - session.createdAt.getTime() < PASSKEY_FRESH_MINUTES * 60_000);
}

/** Their passkeys, the newest first. */
export function passkeysOf(userId: string) {
  return db.passkey.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, createdAt: true, usedAt: true } });
}

/** Starts adding a passkey: what their phone is to be asked. The name it shows is their username, never their email. */
export async function beginAddingPasskey(userId: string, sessionToken: string | null, now = new Date()) {
  if (!(await signedInJustNow(userId, sessionToken, now))) {
    throw new PasskeyError(`For your safety, a passkey can be added only within ${PASSKEY_FRESH_MINUTES} minutes of signing in. Sign out, sign in again, and come back here.`);
  }
  const [person, passkeys] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { username: true } }),
    db.passkey.findMany({ where: { userId }, select: { id: true, transports: true } }),
  ]);
  if (!person?.username) throw new PasskeyError("Choose a username first.");
  if (passkeys.length >= PASSKEYS_MAX) throw new PasskeyError(`You can have ${PASSKEYS_MAX} passkeys. Remove one first.`);
  const party = relyingParty();
  const options = await generateRegistrationOptions({
    rpName: party.name,
    rpID: party.id,
    userName: person.username,
    userID: new TextEncoder().encode(userId),
    attestationType: "none",
    excludeCredentials: passkeys,
    // (found on the phone without an address being typed, and it asks for the fingerprint, face or PIN each time)
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  return { options, ...(await ask(options.challenge, userId, now)) };
}

/** Finishes adding a passkey with the phone's answer. */
export async function finishAddingPasskey(userId: string, challengeId: string | null | undefined, response: RegistrationResponseJSON, name: string, now = new Date()): Promise<void> {
  const expectedChallenge = await takeChallenge(challengeId, userId, now);
  const party = relyingParty();
  const checked = await verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin: party.origin, expectedRPID: party.id }).catch(() => null);
  if (!checked?.verified) throw new PasskeyError(NOT_CHECKED);
  const { id, publicKey, counter, transports } = checked.registrationInfo.credential;
  if (await db.passkey.count({ where: { id } })) throw new PasskeyError("That passkey is already in use.");
  await db.passkey.create({ data: { id, userId, publicKey, counter, transports: transports ?? [], name: name.trim().slice(0, PASSKEY_NAME_MAX) || "Passkey" } });
  await notify({ userId, kind: "ACCOUNT", detail: "A passkey was added to your account" });
}

/** Removes one of their passkeys, by its id. */
export async function removePasskey(userId: string, id: string): Promise<boolean> {
  const { count } = await db.passkey.deleteMany({ where: { id, userId } });
  if (count) await notify({ userId, kind: "ACCOUNT", detail: "A passkey was removed from your account" });
  return Boolean(count);
}

/** Starts signing in: nobody is named, and the phone offers the passkeys it holds for this site. */
export async function beginPasskeySignIn(now = new Date()) {
  const options = await generateAuthenticationOptions({ rpID: relyingParty().id, userVerification: "required" });
  return { options, ...(await ask(options.challenge, null, now)) };
}

/** Finishes signing in with the phone's answer: a new sign-in, told to the account like any other. */
export async function finishPasskeySignIn(challengeId: string | null | undefined, response: AuthenticationResponseJSON, now = new Date()): Promise<{ userId: string; token: string; expires: Date }> {
  const expectedChallenge = await takeChallenge(challengeId, null, now);
  const passkey = typeof response?.id === "string" ? await db.passkey.findUnique({ where: { id: response.id }, select: { id: true, userId: true, publicKey: true, counter: true, transports: true } }) : null;
  if (!passkey) throw new PasskeyError(NOT_CHECKED);
  const party = relyingParty();
  // (a count that goes backwards means a copy of the key: refused here, as any other answer that does not check)
  const checked = await verifyAuthenticationResponse({
    response,
    expectedChallenge,
    expectedOrigin: party.origin,
    expectedRPID: party.id,
    credential: { id: passkey.id, publicKey: new Uint8Array(passkey.publicKey), counter: Number(passkey.counter), transports: passkey.transports as AuthenticatorTransport[] },
  }).catch(() => null);
  if (!checked?.verified) throw new PasskeyError(NOT_CHECKED);
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(now.getTime() + SESSION_DAYS * 86_400_000);
  await db.$transaction([
    db.passkey.update({ where: { id: passkey.id }, data: { counter: checked.authenticationInfo.newCounter, usedAt: now } }),
    db.session.create({ data: { sessionToken: token, userId: passkey.userId, expires } }),
  ]);
  await notify({ userId: passkey.userId, kind: "SIGN_IN" }).catch((error: unknown) => console.error("a sign-in could not be noted", error));
  return { userId: passkey.userId, token, expires };
}
