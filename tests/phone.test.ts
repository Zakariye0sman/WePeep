// A verified person (lib/accounts/phone.ts; the owner, 13 November 2026): off until the site has a text-message service;
// on, a code confirms a number, one phone vouches for one account, and only a fingerprint of the number is kept.
import { afterEach, describe, expect, it, vi } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const load = async (on: boolean) => {
  for (const name of ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_VERIFY_SERVICE_SID"]) vi.stubEnv(name, on ? `test-${name}` : "");
  vi.resetModules();
  return import("@/lib/accounts/phone");
};
const twilio = (status: string) => vi.fn(async () => new Response(JSON.stringify({ status }), { status: 200 })) as unknown as typeof fetch;

describe("a verified person", () => {
  it("is not open until the site has a text-message service", async () => {
    const phone = await load(false);
    expect(phone.phoneVerificationOn).toBe(false);
    await expect(phone.sendPhoneCode("anyone", "+15551234567")).rejects.toThrow(/not open/);
  });

  it("confirms a number by its code, keeps only its fingerprint, and lets one phone vouch for one account", async () => {
    const phone = await load(true);
    const ana = await db.user.create({ data: { email: "ana_phone@example.test", username: "ana_phone" }, select: { id: true } });
    const ben = await db.user.create({ data: { email: "ben_phone@example.test", username: "ben_phone" }, select: { id: true } });
    expect([phone.phoneNumber("(555) 123-4567"), phone.phoneNumber("+44 20 7946 0958"), phone.phoneNumber("12")]).toEqual(["+15551234567", "+442079460958", null]);
    await phone.sendPhoneCode(ana.id, "555 123 4567", twilio("pending"));
    await expect(phone.confirmPhoneCode(ana.id, "555 123 4567", "000000", twilio("pending"))).rejects.toThrow(/not right/);
    await phone.confirmPhoneCode(ana.id, "555 123 4567", "123456", twilio("approved"));
    const saved = await db.user.findUniqueOrThrow({ where: { id: ana.id }, select: { phoneFingerprint: true, phoneVerifiedAt: true } });
    expect(saved.phoneVerifiedAt).toBeInstanceOf(Date);
    expect(saved.phoneFingerprint).toBe(phone.phoneFingerprint("+15551234567"));
    expect(saved.phoneFingerprint).not.toContain("5551234567");
    // (the same phone, another account: no)
    await expect(phone.sendPhoneCode(ben.id, "+1 555 123 4567", twilio("pending"))).rejects.toThrow(/another account/);
    await phone.forgetPhoneNumber(ana.id);
    expect((await db.user.findUniqueOrThrow({ where: { id: ana.id }, select: { phoneFingerprint: true } })).phoneFingerprint).toBeNull();
  });
});
