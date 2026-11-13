// A check that whoever asks for a sign-in link is a person (the owner, 13 November 2026, from the review of the app: "Bot
// check at sign-up: Cloudflare's free check (Turnstile)"). Joining needs only an inbox, so a program could make accounts by
// the hundred; Cloudflare, already in front of the site, has a free check that asks a person nothing most of the time.
//
// Off until the owner makes a Turnstile widget for the site in Cloudflare's dashboard and puts its two keys in the live
// settings (NEXT_PUBLIC_TURNSTILE_SITE_KEY, sent to the browser; TURNSTILE_SECRET_KEY, kept on the server), then builds
// the site again. While it is on, the Privacy and Cookie policies say so (Cloudflare reads the browser to decide).
// Cloudflare's answer is asked of it from the server; when it cannot be had, the link is not sent (a program must not get
// through because Cloudflare was slow), and the person is told to try again.

export const TURNSTILE_SITE_KEY: string | null = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "").trim() || null;
const SECRET = (process.env.TURNSTILE_SECRET_KEY ?? "").trim() || null;

/** Whether the check is on: both keys are set. */
export const turnstileOn = TURNSTILE_SITE_KEY !== null && SECRET !== null;

/** Cloudflare's script for the check, and where its answer is asked for. */
export const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js";
const VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Whether Cloudflare says the check's token (the form's "cf-turnstile-response") came from a person, just now, on this
 * site. True when the check is off. `fetcher`: for the tests.
 */
export async function passedTurnstile(token: string | null | undefined, fetcher: typeof fetch = fetch): Promise<boolean> {
  if (!turnstileOn) return true;
  if (!token || token.length > 4096) return false;
  try {
    const answer = await fetcher(VERIFY, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret: SECRET!, response: token }),
      signal: AbortSignal.timeout(8000),
    });
    if (!answer.ok) return false;
    const said = (await answer.json()) as { success?: unknown };
    return said.success === true;
  } catch {
    return false;
  }
}
