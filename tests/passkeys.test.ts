// Passkeys (docs/features/safety.md): adding one, signing in with it, and what must be refused. There is no phone here,
// so `Phone` (tests/helpers/phone.ts) is a software authenticator, and these go through the real checks, signatures and
// all. Against a real (temporary) database. People are fictional.
import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { Phone, url } from "./helpers/phone";
import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const {
  beginAddingPasskey,
  beginPasskeySignIn,
  finishAddingPasskey,
  finishPasskeySignIn,
  passkeysOf,
  removePasskey,
  signedInJustNow,
  PasskeyError,
  PASSKEY_CHALLENGE_MINUTES,
  PASSKEY_FRESH_MINUTES,
  PASSKEY_NAME_MAX,
  PASSKEYS_MAX,
} = await import("@/lib/accounts/passkeys");
const { signInsOf, endSignIn, sessionMark } = await import("@/lib/safety/sessions");
const { housekeeping } = await import("@/lib/site/housekeeping");
const { siteBase } = await import("@/lib/site/share");

let made = 0;
/** Someone just signed in: their account and that sign-in's token. */
async function person(name = "ana", signedInAt = new Date()) {
  made += 1;
  const username = `${name}_${made}`;
  const { id } = await db.user.create({ data: { email: `${username}@example.test`, username }, select: { id: true } });
  const token = `test-token-${made}-${randomBytes(12).toString("hex")}`;
  await db.session.create({ data: { sessionToken: token, userId: id, expires: new Date(Date.now() + 86_400_000), createdAt: signedInAt } });
  return { id, token, username };
}
/** Adds a passkey on a phone, all the way through. */
async function addOn(phone: Phone, who: { id: string; token: string }, name = "My phone") {
  const { options, challengeId } = await beginAddingPasskey(who.id, who.token);
  await finishAddingPasskey(who.id, challengeId, phone.make(options.challenge), name);
}
async function signInWith(phone: Phone) {
  const { options, challengeId } = await beginPasskeySignIn();
  return finishPasskeySignIn(challengeId, phone.answer(options.challenge));
}
const noticesOf = (userId: string, kind: "ACCOUNT" | "SIGN_IN") => db.notification.findMany({ where: { userId, kind }, select: { detail: true } });

describe("adding a passkey", () => {
  it("keeps only the public key, and tells them", async () => {
    const ana = await person();
    const phone = new Phone();
    await addOn(phone, ana, "  Work phone  ");
    expect(await passkeysOf(ana.id)).toMatchObject([{ id: url(phone.id), name: "Work phone", usedAt: null }]);
    const row = await db.passkey.findUniqueOrThrow({ where: { id: url(phone.id) } });
    expect(row.publicKey.length).toBeGreaterThan(64);
    expect(row.transports).toEqual(["internal"]);
    expect(await noticesOf(ana.id, "ACCOUNT")).toEqual([{ detail: "A passkey was added to your account" }]);
  });

  it("asks for a passkey found by the phone, with no attestation, under a username and never an email", async () => {
    const ana = await person();
    const { options } = await beginAddingPasskey(ana.id, ana.token);
    expect(options.user.name).toBe(ana.username);
    expect(JSON.stringify(options)).not.toContain("example.test");
    expect(options.attestation).toBe("none");
    expect(options.authenticatorSelection).toMatchObject({ residentKey: "required", userVerification: "required" });
    expect(options.rp).toMatchObject({ id: siteBase().hostname, name: "Prosophic" });
  });

  it("is refused when the sign-in is not recent, so a phone left signed in gives no way back in", async () => {
    const stale = await person("stale", new Date(Date.now() - (PASSKEY_FRESH_MINUTES + 1) * 60_000));
    expect(await signedInJustNow(stale.id, stale.token)).toBe(false);
    await expect(beginAddingPasskey(stale.id, stale.token)).rejects.toThrow(/For your safety/);
    await expect(beginAddingPasskey(stale.id, null)).rejects.toBeInstanceOf(PasskeyError);
    expect(await db.passkeyChallenge.count({ where: { userId: stale.id } })).toBe(0);
  });

  it("is refused on someone else's sign-in", async () => {
    const ana = await person();
    const other = await person("other");
    expect(await signedInJustNow(ana.id, other.token)).toBe(false);
    await expect(beginAddingPasskey(ana.id, other.token)).rejects.toBeInstanceOf(PasskeyError);
  });

  it("is refused on the wrong site, or without the fingerprint, face or PIN", async () => {
    const ana = await person();
    for (const phone of [new Phone({ origin: "https://prosophic-sign-in.example" }), new Phone({ rpId: "prosophic-sign-in.example" }), new Phone({ verified: false }), new Phone({ present: false })]) {
      const { options, challengeId } = await beginAddingPasskey(ana.id, ana.token);
      await expect(finishAddingPasskey(ana.id, challengeId, phone.make(options.challenge), "")).rejects.toBeInstanceOf(PasskeyError);
    }
    expect(await passkeysOf(ana.id)).toEqual([]);
    expect(await noticesOf(ana.id, "ACCOUNT")).toEqual([]);
  });

  it("will not take a passkey already on an account, theirs or anyone's", async () => {
    const ana = await person();
    const other = await person("other");
    const phone = new Phone();
    await addOn(phone, ana);
    await expect(addOn(phone, other)).rejects.toThrow(/already in use/);
    expect(await passkeysOf(other.id)).toEqual([]);
  });

  it("stops at the most anyone may have, and cuts a long name", async () => {
    const ana = await person();
    await addOn(new Phone(), ana, "x".repeat(PASSKEY_NAME_MAX + 20));
    expect((await passkeysOf(ana.id))[0].name).toHaveLength(PASSKEY_NAME_MAX);
    await Promise.all(Array.from({ length: PASSKEYS_MAX - 1 }, (_, index) => db.passkey.create({ data: { id: `spare-${ana.id}-${index}`, userId: ana.id, publicKey: Buffer.alloc(8), transports: [], name: "Spare" } })));
    await expect(beginAddingPasskey(ana.id, ana.token)).rejects.toThrow(/Remove one first/);
  });
});

describe("questions to a phone", () => {
  it("work once", async () => {
    const ana = await person();
    const phone = new Phone();
    await addOn(phone, ana);
    const { options, challengeId } = await beginPasskeySignIn();
    await finishPasskeySignIn(challengeId, phone.answer(options.challenge));
    phone.count += 1;
    await expect(finishPasskeySignIn(challengeId, phone.answer(options.challenge))).rejects.toBeInstanceOf(PasskeyError);
  });

  it("are used up by a wrong answer too", async () => {
    const ana = await person();
    const phone = new Phone();
    await addOn(phone, ana);
    const { options, challengeId } = await beginPasskeySignIn();
    await expect(finishPasskeySignIn(challengeId, phone.answer("not-the-question"))).rejects.toBeInstanceOf(PasskeyError);
    await expect(finishPasskeySignIn(challengeId, phone.answer(options.challenge))).rejects.toBeInstanceOf(PasskeyError);
  });

  it("run out", async () => {
    const ana = await person();
    const phone = new Phone();
    await addOn(phone, ana);
    const asked = new Date(Date.now() - (PASSKEY_CHALLENGE_MINUTES + 1) * 60_000);
    const { options, challengeId } = await beginPasskeySignIn(asked);
    await expect(finishPasskeySignIn(challengeId, phone.answer(options.challenge))).rejects.toThrow(/too long/);
  });

  it("are for what they were asked for, and for whom", async () => {
    const ana = await person();
    const other = await person("other");
    const phone = new Phone();
    await addOn(phone, ana);
    // (one for adding cannot sign in)
    const adding = await beginAddingPasskey(ana.id, ana.token);
    await expect(finishPasskeySignIn(adding.challengeId, phone.answer(adding.options.challenge))).rejects.toBeInstanceOf(PasskeyError);
    // (one for signing in cannot add)
    const signingIn = await beginPasskeySignIn();
    await expect(finishAddingPasskey(ana.id, signingIn.challengeId, new Phone().make(signingIn.options.challenge), "")).rejects.toBeInstanceOf(PasskeyError);
    // (one for this person cannot add to that one)
    const theirs = await beginAddingPasskey(ana.id, ana.token);
    await expect(finishAddingPasskey(other.id, theirs.challengeId, new Phone().make(theirs.options.challenge), "")).rejects.toBeInstanceOf(PasskeyError);
    expect(await passkeysOf(other.id)).toEqual([]);
  });

  it("are refused with no question at all", async () => {
    await expect(finishPasskeySignIn(undefined, new Phone().answer("anything"))).rejects.toBeInstanceOf(PasskeyError);
    await expect(finishPasskeySignIn("no-such-question", new Phone().answer("anything"))).rejects.toBeInstanceOf(PasskeyError);
  });

  it("are cleared away when they have run out", async () => {
    const old = await beginPasskeySignIn(new Date(Date.now() - 3_600_000));
    const live = await beginPasskeySignIn();
    await housekeeping();
    expect(await db.passkeyChallenge.count({ where: { id: old.challengeId } })).toBe(0);
    expect(await db.passkeyChallenge.count({ where: { id: live.challengeId } })).toBe(1);
  });
});

describe("signing in with a passkey", () => {
  it("makes a sign-in like any other: told, listed, and ended the same way", async () => {
    const ana = await person();
    const phone = new Phone();
    await addOn(phone, ana);
    const { userId, token, expires } = await signInWith(phone);
    expect(userId).toBe(ana.id);
    expect(expires.getTime()).toBeGreaterThan(Date.now() + 86_400_000);
    expect(token).toMatch(/^[A-Za-z0-9_-]{16,200}$/);   // (lib/accounts/on-this-phone.ts keeps only tokens of this form)
    expect(await noticesOf(ana.id, "SIGN_IN")).toHaveLength(1);
    expect((await signInsOf(ana.id, token)).find((row) => row.here)?.mark).toBe(sessionMark(token));
    expect((await passkeysOf(ana.id))[0].usedAt).not.toBeNull();
    expect(await endSignIn(ana.id, sessionMark(token))).toBe(true);
    expect(await db.session.count({ where: { sessionToken: token } })).toBe(0);
  });

  it("names nobody when it asks: the phone offers what it holds", async () => {
    const { options } = await beginPasskeySignIn();
    expect(options.allowCredentials ?? []).toEqual([]);
    expect(options.userVerification).toBe("required");
    expect(options.rpId).toBe(siteBase().hostname);
  });

  it("is refused for a passkey nobody has, in the same words as one that does not check", async () => {
    const ana = await person();
    const phone = new Phone();
    await addOn(phone, ana);
    const unknown = beginPasskeySignIn().then(({ options, challengeId }) => finishPasskeySignIn(challengeId, new Phone().answer(options.challenge)));
    const forged = beginPasskeySignIn().then(({ options, challengeId }) => finishPasskeySignIn(challengeId, phone.answer(options.challenge, new Phone().keys.privateKey)));
    const said = await Promise.all([unknown, forged].map((attempt) => attempt.then(() => "signed in", (error: Error) => error.message)));
    expect(said[0]).toBe("That passkey could not be checked. Please try again.");
    expect(said[1]).toBe(said[0]);
    expect(await db.session.count({ where: { userId: ana.id } })).toBe(1);
  });

  it("is refused on the wrong site, or without the fingerprint, face or PIN", async () => {
    const ana = await person();
    const phone = new Phone();
    await addOn(phone, ana);
    for (const settings of [{ origin: "https://prosophic-sign-in.example" }, { rpId: "prosophic-sign-in.example" }, { verified: false }, { present: false }]) {
      const copy = Object.assign(new Phone(settings), { id: phone.id, keys: phone.keys });
      await expect(signInWith(copy)).rejects.toBeInstanceOf(PasskeyError);
    }
    expect(await db.session.count({ where: { userId: ana.id } })).toBe(1);
  });

  it("is refused when the use count goes backwards: that is a copy of the key", async () => {
    const ana = await person();
    const phone = new Phone();
    await addOn(phone, ana);
    phone.count = 7;
    await signInWith(phone);
    expect(Number((await db.passkey.findUniqueOrThrow({ where: { id: url(phone.id) } })).counter)).toBe(7);
    phone.count = 7;
    await expect(signInWith(phone)).rejects.toBeInstanceOf(PasskeyError);
    phone.count = 3;
    await expect(signInWith(phone)).rejects.toBeInstanceOf(PasskeyError);
    phone.count = 8;
    await signInWith(phone);
  });

  it("works for a phone that does not count, as synced passkeys do not", async () => {
    const ana = await person();
    const phone = new Phone();
    await addOn(phone, ana);
    await signInWith(phone);
    await signInWith(phone);
    expect(await db.session.count({ where: { userId: ana.id } })).toBe(3);
  });

  it("survives malformed answers: refused, not a failure of the server", async () => {
    const ana = await person();
    const phone = new Phone();
    await addOn(phone, ana);
    for (const junk of [null, {}, { id: 5 }, { id: url(phone.id) }, { id: url(phone.id), response: {} }, "text"]) {
      const { challengeId } = await beginPasskeySignIn();
      await expect(finishPasskeySignIn(challengeId, junk as never)).rejects.toBeInstanceOf(PasskeyError);
    }
  });

  it("outlasts signing out everywhere, as it must for anyone to get back in", async () => {
    const ana = await person();
    const phone = new Phone();
    await addOn(phone, ana);
    await db.session.deleteMany({ where: { userId: ana.id } });
    expect((await signInWith(phone)).userId).toBe(ana.id);
  });
});

describe("removing a passkey", () => {
  it("is theirs alone to do, is told, and stops it working", async () => {
    const ana = await person();
    const other = await person("other");
    const phone = new Phone();
    await addOn(phone, ana);
    expect(await removePasskey(other.id, url(phone.id))).toBe(false);
    expect(await passkeysOf(ana.id)).toHaveLength(1);
    expect(await removePasskey(ana.id, url(phone.id))).toBe(true);
    expect((await noticesOf(ana.id, "ACCOUNT")).map((one) => one.detail)).toContain("A passkey was removed from your account");
    await expect(signInWith(phone)).rejects.toBeInstanceOf(PasskeyError);
  });

  it("goes with the account", async () => {
    const ana = await person();
    const phone = new Phone();
    await addOn(phone, ana);
    await beginAddingPasskey(ana.id, ana.token);
    await db.user.delete({ where: { id: ana.id } });
    expect(await db.passkey.count({ where: { userId: ana.id } })).toBe(0);
    expect(await db.passkeyChallenge.count({ where: { userId: ana.id } })).toBe(0);
    await expect(signInWith(phone)).rejects.toBeInstanceOf(PasskeyError);
  });
});
