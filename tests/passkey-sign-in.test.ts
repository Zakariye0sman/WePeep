// Signing in with a passkey from end to end, but for the browser's own prompt: the server functions (app/passkey-actions.ts),
// the cookies they set, and then Auth.js itself, asked who that cookie belongs to. A session made outside Auth.js is
// only worth anything if Auth.js takes it for its own. Against a real (temporary) database. People are fictional.
import { randomBytes } from "node:crypto";

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Phone } from "./helpers/phone";
import { withTestDatabase } from "./helpers/test-db";

type Kept = { value: string; options?: Record<string, unknown> };
const browser = vi.hoisted(() => ({ cookies: new Map<string, { value: string; options?: Record<string, unknown> }>(), viewerId: "" }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (browser.cookies.has(name) ? { name, value: browser.cookies.get(name)!.value } : undefined),
    set: (name: string, value: string, options?: Record<string, unknown>) => browser.cookies.set(name, { value, options } satisfies Kept),
    delete: (name: string) => browser.cookies.delete(name),
  }),
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }),
}));
vi.mock("next/cache", () => ({ refresh: () => undefined }));
vi.mock("@/lib/accounts/session", () => ({ requireViewer: async () => ({ id: browser.viewerId }) }));

await withTestDatabase();
process.env.AUTH_SECRET ??= "test-only-secret-not-used-anywhere-else";
const { db } = await import("@/lib/db");
const { handlers } = await import("@/auth");
const { passkeyAddAction, passkeyAddOptionsAction, passkeySignInAction, passkeySignInOptionsAction, removePasskeyAction } = await import("@/app/passkey-actions");
const { PASSKEY_COOKIE, SESSION_COOKIE } = await import("@/lib/accounts/on-this-phone");
const { passkeysOf } = await import("@/lib/accounts/passkeys");
const { endSignIn, sessionMark } = await import("@/lib/safety/sessions");
const { resetLimits } = await import("@/lib/moderation/limits");
const { siteBase } = await import("@/lib/site/share");

/** Who Auth.js itself says a session cookie belongs to: its real session endpoint, as the app asks it. */
async function whoAuthSays(token: string | undefined) {
  const request = new NextRequest(`${siteBase().origin}/api/auth/session`, { headers: { cookie: `${SESSION_COOKIE}=${token}` } });
  return (await (await handlers.GET(request)).json()) as { user?: { id: string; username: string | null } } | null;
}

let made = 0;
/** Someone just signed in, as a browser holds that: their sign-in in its cookie. */
async function signedIn(name = "ana") {
  made += 1;
  const username = `${name}_${made}`;
  const { id } = await db.user.create({ data: { email: `${username}@example.test`, username }, select: { id: true } });
  const token = `test-token-${made}-${randomBytes(12).toString("hex")}`;
  await db.session.create({ data: { sessionToken: token, userId: id, expires: new Date(Date.now() + 86_400_000) } });
  browser.cookies.set(SESSION_COOKIE, { value: token });
  browser.viewerId = id;
  return { id, username, token };
}
/** The whole of adding a passkey in Settings, as the page does it. */
async function add(phone: Phone, name = "My phone") {
  const asked = await passkeyAddOptionsAction();
  if (!("options" in asked)) throw new Error(asked.error);
  return passkeyAddAction(phone.make(asked.options.challenge), name);
}
/** The whole of signing in on the sign-in page, as the page does it. */
async function signIn(phone: Phone) {
  const asked = await passkeySignInOptionsAction();
  if (!("options" in asked)) return asked;
  return passkeySignInAction(phone.answer(asked.options.challenge));
}

beforeEach(() => {
  browser.cookies.clear();
  browser.viewerId = "";
  resetLimits();
});

describe("Signing in with a passkey, to what Auth.js sees", () => {
  it("leaves a cookie that Auth.js reads as that person", async () => {
    const ana = await signedIn();
    const phone = new Phone();
    expect(await add(phone)).toEqual({});
    browser.cookies.clear();   // (signed out, on the same phone)

    expect(await signIn(phone)).toEqual({});
    const session = browser.cookies.get(SESSION_COOKIE);
    expect(session?.value).toBeTruthy();
    expect(session?.value).not.toBe(ana.token);
    expect((await whoAuthSays(session?.value))?.user).toMatchObject({ id: ana.id, username: ana.username });
  });

  it("is ended like any other sign-in: Auth.js stops knowing it", async () => {
    const ana = await signedIn();
    const phone = new Phone();
    await add(phone);
    browser.cookies.clear();
    await signIn(phone);
    const token = browser.cookies.get(SESSION_COOKIE)!.value;
    expect(await endSignIn(ana.id, sessionMark(token))).toBe(true);
    expect(await whoAuthSays(token)).toBeNull();
  });

  it("marks its cookies as Auth.js marks its own, and clears the question", async () => {
    await signedIn();
    const phone = new Phone();
    await add(phone);
    browser.cookies.clear();
    const asked = await passkeySignInOptionsAction();
    expect(browser.cookies.get(PASSKEY_COOKIE)?.options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
    await passkeySignInAction(phone.answer("options" in asked ? asked.options.challenge : ""));
    expect(browser.cookies.has(PASSKEY_COOKIE)).toBe(false);
    expect(browser.cookies.get(SESSION_COOKIE)?.options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
    expect(browser.cookies.get(SESSION_COOKIE)?.options?.expires).toBeInstanceOf(Date);
  });

  it("sets no sign-in when the answer is refused, and says so without saying why", async () => {
    await signedIn();
    const phone = new Phone();
    await add(phone);
    browser.cookies.clear();
    expect(await signIn(new Phone())).toEqual({ error: "That passkey could not be checked. Please try again." });
    expect(browser.cookies.has(SESSION_COOKIE)).toBe(false);
    expect(browser.cookies.has(PASSKEY_COOKIE)).toBe(false);
  });

  it("refuses an answer sent with no question in this browser", async () => {
    await signedIn();
    const phone = new Phone();
    await add(phone);
    browser.cookies.clear();
    const asked = await passkeySignInOptionsAction();
    browser.cookies.delete(PASSKEY_COOKIE);   // (answered from somewhere else than where it was asked)
    expect(await passkeySignInAction(phone.answer("options" in asked ? asked.options.challenge : ""))).toEqual({ error: "That took too long, or was already used. Please try again." });
    expect(browser.cookies.has(SESSION_COOKIE)).toBe(false);
  });

  it("is slowed from one connection, as sign-in links are", async () => {
    for (let tries = 0; tries < 30; tries += 1) expect(await passkeySignInOptionsAction()).toHaveProperty("options");
    expect(await passkeySignInOptionsAction()).toHaveProperty("error");
  });
});

describe("Adding a passkey in Settings", () => {
  it("takes the sign-in from the browser's own cookie, not from anything sent", async () => {
    await signedIn();
    browser.cookies.delete(SESSION_COOKIE);
    expect(await passkeyAddOptionsAction()).toHaveProperty("error");
    expect(browser.cookies.has(PASSKEY_COOKIE)).toBe(false);
  });

  it("refuses to add to someone other than who asked", async () => {
    await signedIn();
    const asked = await passkeyAddOptionsAction();
    await signedIn("other");   // (the same browser, now someone else)
    const said = await passkeyAddAction(new Phone().make("options" in asked ? asked.options.challenge : ""), "");
    expect(said.error).toMatch(/too long/);
    expect(await passkeysOf(browser.viewerId)).toEqual([]);
  });

  it("removes one by its form, and only theirs", async () => {
    const ana = await signedIn();
    const phone = new Phone();
    await add(phone);
    const [{ id }] = await passkeysOf(ana.id);
    await signedIn("other");
    const form = new FormData();
    form.set("id", id);
    await removePasskeyAction(form);
    expect(await passkeysOf(ana.id)).toHaveLength(1);
    browser.viewerId = ana.id;
    await removePasskeyAction(form);
    expect(await passkeysOf(ana.id)).toEqual([]);
  });
});
