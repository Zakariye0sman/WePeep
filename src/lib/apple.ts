// Sign in with Apple: the part Apple makes unlike the others.
//
// Apple does not give a site a fixed secret. The site proves who it is with a short-lived token it signs itself, with
// a private key downloaded once from the Apple Developer account (a .p8 file). Apple accepts such a token for six
// months at most, so it is made here when it is needed and made again well before it runs out: nobody has to
// remember to renew anything.
//
// Four settings switch it on (docs/features/accounts-and-settings.md, "Sign in with Apple"); until they are all there, the sign-in page does not offer
// Apple at all:
//   AUTH_APPLE_ID        the Services ID (for example com.prosophic.signin)
//   AUTH_APPLE_TEAM_ID   the Apple Developer team's ID
//   AUTH_APPLE_KEY_ID    the key's ID
//   AUTH_APPLE_KEY       the private key: the .p8 file's path, or its text
// (A ready-made token in AUTH_APPLE_SECRET is used instead, if one is given: it must then be renewed by hand.)
import { createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";

type Env = Record<string, string | undefined>;

/** Apple accepts a token for up to six months. This one is made for five. */
export const APPLE_SECRET_DAYS = 150;
/** ...and made again once it is this old, so one in use always has months left. */
const REMAKE_AFTER_DAYS = 30;
const DAY = 86_400_000;

const set = (value: string | undefined) => (value ?? "").trim();

/** Whether Apple can be offered: its identifier, and either the key with its two IDs or a ready-made token. */
export function appleIsConfigured(env: Env = process.env): boolean {
  if (!set(env.AUTH_APPLE_ID)) return false;
  return Boolean(set(env.AUTH_APPLE_SECRET) || (set(env.AUTH_APPLE_TEAM_ID) && set(env.AUTH_APPLE_KEY_ID) && set(env.AUTH_APPLE_KEY)));
}

/** The private key, from a setting that is either the key's text or the path of the .p8 file. */
function readKey(setting: string): string {
  const given = setting.trim();
  return given.includes("-----BEGIN") ? given.replace(/\\n/g, "\n") : readFileSync(given, "utf8");
}

const encoded = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/**
 * The token that stands in for a secret with Apple: who the site is (its team and its Services ID), signed with the
 * team's key, good from now for APPLE_SECRET_DAYS.
 */
export function appleClientSecret(settings: { clientId: string; teamId: string; keyId: string; privateKey: string }, now = Date.now()): string {
  const issued = Math.floor(now / 1000);
  const unsigned = `${encoded({ alg: "ES256", kid: settings.keyId })}.${encoded({
    iss: settings.teamId,
    iat: issued,
    exp: issued + APPLE_SECRET_DAYS * 86_400,
    aud: "https://appleid.apple.com",
    sub: settings.clientId,
  })}`;
  // (the signature as a token carries it: the two numbers side by side, not wrapped)
  const signature = sign("sha256", Buffer.from(unsigned), { key: createPrivateKey(settings.privateKey), dsaEncoding: "ieee-p1363" });
  return `${unsigned}.${signature.toString("base64url")}`;
}

let made: { secret: string; at: number; for: string } | null = null;

/**
 * The token to use now: the ready-made one if the site was given one, otherwise one made here, kept, and made again
 * when it is a month old. Empty when Apple is not set up (or its key cannot be read: said once in the log).
 */
export function currentAppleSecret(env: Env = process.env, now = Date.now()): string {
  const ready = set(env.AUTH_APPLE_SECRET);
  if (ready) return ready;
  if (!appleIsConfigured(env)) return "";
  const clientId = set(env.AUTH_APPLE_ID);
  const teamId = set(env.AUTH_APPLE_TEAM_ID);
  const keyId = set(env.AUTH_APPLE_KEY_ID);
  const settings = `${clientId} ${teamId} ${keyId} ${set(env.AUTH_APPLE_KEY).length}`;
  if (made && made.for === settings && now - made.at < REMAKE_AFTER_DAYS * DAY && now >= made.at) return made.secret;
  try {
    made = { secret: appleClientSecret({ clientId, teamId, keyId, privateKey: readKey(env.AUTH_APPLE_KEY as string) }, now), at: now, for: settings };
    return made.secret;
  } catch (error) {
    console.error("[apple] the key for Sign in with Apple could not be used (AUTH_APPLE_KEY):", error instanceof Error ? error.message : error);
    return "";
  }
}
