// Sign in with Apple. Apple gives a site no fixed secret: the site signs a short-lived token with its own key. That
// token must be one Apple would accept (who signed, for whom, for how long), must be made again before it runs out
// without anyone remembering to, and Apple must not be offered at all until every setting it needs is there.
import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { APPLE_SECRET_DAYS, appleClientSecret, appleIsConfigured, currentAppleSecret } from "@/lib/accounts/apple";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
const settings = { AUTH_APPLE_ID: "com.prosophic.signin", AUTH_APPLE_TEAM_ID: "TEAM123456", AUTH_APPLE_KEY_ID: "KEY1234567", AUTH_APPLE_KEY: pem };
const DAY = 86_400_000;

function read(token: string) {
  const [header, claims, signature] = token.split(".");
  const parse = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, string | number>;
  const genuine = verify("sha256", Buffer.from(`${header}.${claims}`), { key: createPublicKey(publicKey.export({ type: "spki", format: "pem" }) as string), dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"));
  return { header: parse(header), claims: parse(claims), genuine };
}

let work: string;
beforeAll(async () => {
  work = await mkdtemp(path.join(tmpdir(), "prosophic-apple-test-"));
});
afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

describe("the token that stands in for a secret with Apple", () => {
  it("says who the site is, to Apple, for five months, and is signed with the team's key", () => {
    const now = Date.parse("2031-03-01T00:00:00Z");
    const token = read(appleClientSecret({ clientId: "com.prosophic.signin", teamId: "TEAM123456", keyId: "KEY1234567", privateKey: pem }, now));
    expect(token.header).toEqual({ alg: "ES256", kid: "KEY1234567" });
    expect(token.claims).toEqual({ iss: "TEAM123456", sub: "com.prosophic.signin", aud: "https://appleid.apple.com", iat: now / 1000, exp: now / 1000 + APPLE_SECRET_DAYS * 86_400 });
    expect(token.genuine).toBe(true);
    expect(APPLE_SECRET_DAYS).toBeLessThan(180);   // (Apple refuses one made for more than six months)
  });

  it("is kept and used again, and made afresh once it is a month old, so one in use always has months left", () => {
    const start = Date.parse("2031-03-01T00:00:00Z");
    const first = currentAppleSecret(settings, start);
    expect(currentAppleSecret(settings, start + 29 * DAY)).toBe(first);
    const second = currentAppleSecret(settings, start + 31 * DAY);
    expect(second).not.toBe(first);
    expect(read(second).claims.iat).toBe((start + 31 * DAY) / 1000);
    // however long the site runs, the one handed out is never within three months of running out
    for (let day = 31; day < 800; day += 7) {
      const at = start + day * DAY;
      expect(Number(read(currentAppleSecret(settings, at)).claims.exp) * 1000 - at, `day ${day}`).toBeGreaterThan(100 * DAY);
    }
  });

  it("is made again when the settings change, and reads the key from a file as well as from its text", async () => {
    const file = path.join(work, "AuthKey_KEY1234567.p8");
    await writeFile(file, pem);
    const now = Date.parse("2031-03-01T00:00:00Z");
    const fromFile = read(currentAppleSecret({ ...settings, AUTH_APPLE_KEY: file, AUTH_APPLE_KEY_ID: "OTHERKEY99" }, now));
    expect([fromFile.header.kid, fromFile.genuine]).toEqual(["OTHERKEY99", true]);
    // (a key pasted on one line, with \n where its lines break, as a hosting service's settings page takes it)
    expect(read(currentAppleSecret({ ...settings, AUTH_APPLE_KEY: pem.trim().replace(/\n/g, "\\n") }, now)).genuine).toBe(true);
  });

  it("is the ready-made one when the site was given one", () => {
    expect(currentAppleSecret({ AUTH_APPLE_ID: "com.prosophic.signin", AUTH_APPLE_SECRET: "made.by.hand" })).toBe("made.by.hand");
  });

  it("is empty, and says so once in the log, when the key cannot be used: sign-in must not crash the site", () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(currentAppleSecret({ ...settings, AUTH_APPLE_KEY: path.join(work, "missing.p8") })).toBe("");
    expect(currentAppleSecret({ ...settings, AUTH_APPLE_KEY: "-----BEGIN PRIVATE KEY-----\nnonsense\n-----END PRIVATE KEY-----" })).toBe("");
    expect(said).toHaveBeenCalledTimes(2);
    said.mockRestore();
  });
});

describe("offering Apple", () => {
  it("happens only when everything it needs is there", () => {
    expect(appleIsConfigured(settings)).toBe(true);
    expect(appleIsConfigured({ AUTH_APPLE_ID: "com.prosophic.signin", AUTH_APPLE_SECRET: "made.by.hand" })).toBe(true);
    expect(appleIsConfigured({})).toBe(false);
    for (const missing of ["AUTH_APPLE_ID", "AUTH_APPLE_TEAM_ID", "AUTH_APPLE_KEY_ID", "AUTH_APPLE_KEY"] as const) {
      expect(appleIsConfigured({ ...settings, [missing]: "" }), missing).toBe(false);
      expect(appleIsConfigured({ ...settings, [missing]: "   " }), missing).toBe(false);
    }
    expect(currentAppleSecret({})).toBe("");
  });
});
