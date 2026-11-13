// The check that a person asks for a sign-in link (lib/accounts/turnstile.ts; the owner, 13 November 2026): off until both
// keys are set; on, Cloudflare's answer decides, and no answer means no link.
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const load = async (keys: boolean) => {
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", keys ? "0x4AAAA-site" : "");
  vi.stubEnv("TURNSTILE_SECRET_KEY", keys ? "0x4AAAA-secret" : "");
  vi.resetModules();
  return import("@/lib/accounts/turnstile");
};
const answering = (body: unknown, ok = true) => vi.fn(async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500 })) as unknown as typeof fetch;

describe("the person check", () => {
  it("is off, and lets everyone through, until both keys are set", async () => {
    const { turnstileOn, passedTurnstile } = await load(false);
    expect(turnstileOn).toBe(false);
    expect(await passedTurnstile(null)).toBe(true);
  });

  it("on, passes what Cloudflare says came from a person, and nothing else", async () => {
    const { turnstileOn, passedTurnstile } = await load(true);
    expect(turnstileOn).toBe(true);
    expect(await passedTurnstile("token", answering({ success: true }))).toBe(true);
    expect(await passedTurnstile("token", answering({ success: false }))).toBe(false);
    expect(await passedTurnstile("", answering({ success: true }))).toBe(false);
    // (no answer, or a broken one: no link)
    expect(await passedTurnstile("token", answering({}, false))).toBe(false);
    expect(await passedTurnstile("token", vi.fn(async () => { throw new Error("offline"); }) as unknown as typeof fetch)).toBe(false);
  });
});
