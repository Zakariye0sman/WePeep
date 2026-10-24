// Several accounts on one phone (lib/accounts/on-this-phone.ts), against a real (temporary) database. What must hold: only
// well-formed tokens are read from the cookie; the accounts kept are sign-ins still good, of accounts with a username,
// each once, never the one in use, and reading them ends nothing (a page drawn just after a switch sees the new cookie
// with the old sign-in, and must not end the account just kept); adding one keeps the one in
// use first, five accounts on a phone at most; switching gives the sign-in to use, keeps the one that was in use, and
// moves this phone's notifications to the account now in use; signing out of every account ends them all, with their
// notifications. The people are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { ACCOUNTS_MAX, endKept, keepForAnother, keptAccounts, switchTo, tokensIn } = await import("@/lib/accounts/on-this-phone");

const DAY = 86_400_000;
let counter = 0;
const person = async (username: string | null) => (await db.user.create({ data: { email: `person${(counter += 1)}@example.test`, username }, select: { id: true } })).id;
/** A sign-in of that person (good for `days` more days), as Auth.js keeps one: its token. */
const signIn = async (userId: string, days = 30) => {
  const token = `sign-in-${userId}-${(counter += 1)}`;
  await db.session.create({ data: { sessionToken: token, userId, expires: new Date(Date.now() + days * DAY) } });
  return token;
};
const phone = (endpoint: string, userId: string, sessionToken: string) => db.pushSubscription.create({ data: { userId, sessionToken, endpoint, p256dh: "public-part", auth: "secret-part" } });

describe("the accounts on one phone", () => {
  it("are read from well-formed tokens only, each once, four at most beside the one in use", () => {
    expect(tokensIn(undefined)).toEqual([]);
    expect(tokensIn("short.has spaces in it here.abcdefghijklmnop")).toEqual(["abcdefghijklmnop"]);
    const many = Array.from({ length: 7 }, (_, at) => `a-sign-in-token-${at}`);
    expect(tokensIn([many[0], ...many].join("."))).toEqual(many.slice(0, ACCOUNTS_MAX - 1));
  });

  it("are sign-ins still good, of accounts with a username, each once, never the one in use, and reading them ends nothing", async () => {
    const ana = await person("ana_reports");
    const ben = await person("ben_writes");
    const nameless = await person(null);
    const inUse = await signIn(ana);
    const kept = [await signIn(ben), await signIn(ben), await signIn(nameless), await signIn(ana), await signIn(ben, -1), "no-such-sign-in-anywhere"];
    expect((await keptAccounts(kept, ana)).map((account) => account.username)).toEqual(["ben_writes"]);
    expect(await db.session.count({ where: { sessionToken: { in: [inUse, ...kept.slice(0, 4)] } } })).toBe(5);
    // (the account in use, its own token kept beside it: as a page drawn just after "Add another account" sees them)
    expect(await keptAccounts([inUse], ana)).toEqual([]);
    expect(await db.session.count({ where: { sessionToken: inUse } })).toBe(1);
  });

  it("keep the one in use first when another is added, five at most", async () => {
    const current = await signIn(await person("dana_local"));
    const others = [await signIn(await person("eve_one")), await signIn(await person("fay_two")), await signIn(await person("gus_three"))];
    expect((await keepForAnother(current, others))?.map((one) => one.token)).toEqual([current, ...others]);
    expect(await keepForAnother(current, [...others, await signIn(await person("hal_four"))])).toBeNull();   // (a sixth: no)
    expect(await keepForAnother(null, others)).toBeNull();
  });

  it("switch, keeping the one that was in use, and this phone's notifications go to the account now in use", async () => {
    const ivy = await person("ivy_here");
    const jon = await person("jon_there");
    const ivyToken = await signIn(ivy);
    const jonToken = await signIn(jon);
    await phone("https://push.example.test/phone-one", ivy, ivyToken);
    const to = await switchTo(ivyToken, [jonToken], jon);
    expect(to?.token).toBe(jonToken);
    expect(to?.keep.map((one) => one.token)).toEqual([ivyToken]);
    expect(await db.pushSubscription.findUnique({ where: { endpoint: "https://push.example.test/phone-one" }, select: { userId: true, sessionToken: true } })).toEqual({ userId: jon, sessionToken: jonToken });
    expect(await switchTo(jonToken, [ivyToken], "someone-not-on-this-phone")).toBeNull();
    const back = await switchTo(null, [ivyToken, jonToken], ivy);   // (signed out, the others kept: continue as one)
    expect(back?.token).toBe(ivyToken);
    expect(back?.keep.map((one) => one.token)).toEqual([jonToken]);
  });

  it("are all signed out by Sign out of every account, with their notifications", async () => {
    const kim = await person("kim_away");
    const token = await signIn(kim);
    await phone("https://push.example.test/phone-two", kim, token);
    await endKept([token]);
    expect(await db.session.count({ where: { sessionToken: token } })).toBe(0);
    expect(await db.pushSubscription.count({ where: { endpoint: "https://push.example.test/phone-two" } })).toBe(0);
  });
});
