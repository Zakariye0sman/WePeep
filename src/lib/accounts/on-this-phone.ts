// Several accounts on one phone (17 October 2026, from the list of what other platforms have that Prosophic did not:
// "continue working"). The account in use is Auth.js's own session cookie. The others signed in on this phone are kept
// in one more cookie, holding their sign-in (session) tokens: as secret as the session cookie, and kept the same way
// (this site's only, never readable by scripts, sent over https only on the live site). Switching swaps them, and this
// phone's notifications (lib/notifications/push.ts keeps them with a sign-in) move to the account now in use. Nothing new is stored on
// the server: a token that no longer names a sign-in still good (signed out, signed out everywhere, the account
// deleted, expired) is dropped as the cookie is read.
import { db } from "@/lib/db";

/** How many accounts one phone may have signed in, the one in use included. */
export const ACCOUNTS_MAX = 5;
/** Over https (the live site), a cookie's name says it is sent only that way, as Auth.js's own do. */
const overHttps = (process.env.AUTH_URL ?? "").startsWith("https://");
/** Auth.js's session cookie (its own default name), and the one that keeps the others. */
export const SESSION_COOKIE = `${overHttps ? "__Secure-" : ""}authjs.session-token`;
export const ACCOUNTS_COOKIE = `${overHttps ? "__Secure-" : ""}prosophic.accounts`;
/** Ties a phone's answer to the question it was asked, for minutes (lib/accounts/passkeys.ts). */
export const PASSKEY_COOKIE = `${overHttps ? "__Secure-" : ""}prosophic.passkey`;

/** How either cookie is set: as Auth.js sets its own, to last as long as what it holds. */
export const cookieOptions = (expires: Date) => ({ httpOnly: true, sameSite: "lax" as const, path: "/", secure: overHttps, expires });

/** The sign-in tokens in the cookie's value: well formed, each once, at most ACCOUNTS_MAX - 1. */
export function tokensIn(value: string | null | undefined): string[] {
  return [...new Set((value ?? "").split(".").filter((token) => /^[A-Za-z0-9_-]{16,200}$/.test(token)))].slice(0, ACCOUNTS_MAX - 1);
}

export type PhoneAccount = { userId: string; username: string; displayName: string | null; avatarId: string | null };
export type Kept = { token: string; expires: Date };

/** The sign-in in use (its token), if it is still good. */
async function inUse(token: string | null, now: Date) {
  if (!token) return null;
  const session = await db.session.findUnique({ where: { sessionToken: token }, select: { sessionToken: true, userId: true, expires: true } });
  return session && session.expires > now ? session : null;
}

/**
 * The accounts kept on this phone, from the cookie's tokens, the most recently used first: sign-ins still good, of
 * accounts with a username, each account once, never the one in use (`inUseId`). Nothing is ended here: this is read
 * as pages are drawn, and a page drawn just after a switch can see the new cookie with the old sign-in. A sign-in left
 * out (a second one of an account) ends by itself, or with "Sign out of every account on this phone".
 */
export async function keptAccounts(tokens: string[], inUseId: string | null, now = new Date()): Promise<(PhoneAccount & Kept)[]> {
  if (!tokens.length) return [];
  const sessions = await db.session.findMany({
    where: { sessionToken: { in: tokens }, expires: { gt: now } },
    select: { sessionToken: true, expires: true, user: { select: { id: true, username: true, displayName: true, avatarId: true } } },
  });
  const kept: (PhoneAccount & Kept)[] = [];
  for (const token of tokens) {
    const session = sessions.find((one) => one.sessionToken === token);
    if (!session || !session.user.username) continue;
    if (session.user.id === inUseId || kept.some((account) => account.userId === session.user.id)) continue;
    kept.push({ token, expires: session.expires, userId: session.user.id, username: session.user.username, displayName: session.user.displayName, avatarId: session.user.avatarId });
  }
  return kept;
}

/**
 * "Add another account": what to keep while the next one signs in (the account in use first, then the others). Null
 * when nobody is signed in, or when the phone has as many accounts as it may.
 */
export async function keepForAnother(current: string | null, tokens: string[], now = new Date()): Promise<Kept[] | null> {
  const session = await inUse(current, now);
  if (!session) return null;
  const kept = await keptAccounts(tokens, session.userId, now);
  if (kept.length + 2 > ACCOUNTS_MAX) return null;
  return [{ token: session.sessionToken, expires: session.expires }, ...kept.map(({ token, expires }) => ({ token, expires }))];
}

/**
 * Switching to an account kept on this phone (`userId`): its sign-in, to use now, and what to keep (the one in use
 * first, if it is still good). This phone's notifications go with the switch. Null when that account is not kept here.
 */
export async function switchTo(current: string | null, tokens: string[], userId: string, now = new Date()): Promise<{ token: string; expires: Date; keep: Kept[] } | null> {
  const session = await inUse(current, now);
  const kept = await keptAccounts(tokens, session?.userId ?? null, now);
  const target = kept.find((account) => account.userId === userId);
  if (!target) return null;
  if (session) await db.pushSubscription.updateMany({ where: { sessionToken: session.sessionToken }, data: { sessionToken: target.token, userId: target.userId } });
  const keep = [...(session ? [{ token: session.sessionToken, expires: session.expires }] : []), ...kept.filter((account) => account !== target).map(({ token, expires }) => ({ token, expires }))];
  return { token: target.token, expires: target.expires, keep: keep.slice(0, ACCOUNTS_MAX - 1) };
}

/** "Sign out of every account on this phone": the sign-ins kept here end (the one in use, by Auth.js's own sign-out). */
export async function endKept(tokens: string[]): Promise<void> {
  if (tokens.length) await db.session.deleteMany({ where: { sessionToken: { in: tokens } } });
}

/** Where the cookies are written (a server action's cookie store). */
type Jar = { set(name: string, value: string, options: ReturnType<typeof cookieOptions>): unknown };

/** The cookie that keeps the others, written for what is kept (or cleared, when nothing is). */
export function writeKept(jar: Jar, keep: Kept[]): void {
  if (!keep.length) return clearCookie(jar, ACCOUNTS_COOKIE);
  jar.set(ACCOUNTS_COOKIE, keep.map((one) => one.token).join("."), cookieOptions(new Date(Math.max(...keep.map((one) => one.expires.getTime())))));
}

/** A cookie cleared with the marks it was set with (a __Secure- one is cleared only by the same kind of cookie). */
export function clearCookie(jar: Jar, name: string): void {
  jar.set(name, "", cookieOptions(new Date(0)));
}
