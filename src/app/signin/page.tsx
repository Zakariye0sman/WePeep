// Sign in: an emailed link, or Google when it is set up. No password to choose, remember or leak.
//
// The page is laid out the way people know from other sites: on a wide screen, the brand and what the site is on the
// left, the form on the right, the policies at the bottom. What illustrates the left side is REAL and current -- today's
// headlines from the newsrooms with their scores, and photos members actually posted -- never a stock picture or an
// invented example. When there is nothing real to show yet, nothing is shown there.
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { appleIsConfigured, auth, googleIsConfigured, signIn } from "@/auth";
import { AppleLogo } from "@/components/accounts/apple-logo";
import { PasskeySignIn } from "@/components/accounts/passkey-sign-in";
import { InlineAvatar } from "@/components/people/avatar";
import { GoogleLogo } from "@/components/accounts/google-logo";
import { NewsPicture } from "@/components/news/news-picture";
import { NewsScore } from "@/components/news/news-score";
import { Logo } from "@/components/shell/logo";
import { SwitchAccount } from "@/components/accounts/phone-accounts";
import { ACCOUNTS_COOKIE, keptAccounts, tokensIn } from "@/lib/accounts/on-this-phone";
import { emailSignInWorks } from "@/lib/accounts/dev-mail";
import { db } from "@/lib/db";
import { excerpt, placeWord, postKind } from "@/lib/site/format";
import { addressKey, allowed } from "@/lib/moderation/limits";
import { passedTurnstile, TURNSTILE_SCRIPT, TURNSTILE_SITE_KEY, turnstileOn } from "@/lib/accounts/turnstile";
import Script from "next/script";
import { newsService } from "@/lib/news";
import { safeReturnPath } from "@/lib/accounts/session";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  email: "Enter a valid email address.",
  Verification: "That sign-in link has expired or was already used. Ask for a new one.",
  Configuration: "Sign-in is not set up correctly on this server. Please try again later.",
  send: "The sign-in email could not be sent. Please try again in a minute.",
  many: "A lot of sign-in links have been asked for in the last hour. Use the newest one in your inbox, or try again later.",
  person: "The check that you are a person did not pass, or could not be made just now. Try again in a moment.",
  AccessDenied: "Signing in with Google was cancelled. You can try again, or use your email instead.",
  OAuthSignin: "Google could not be reached just now. Please try again, or use your email instead.",
  OAuthCallbackError: "Signing in with Google did not work. Please try again, or use your email instead.",
  OAuthAccountNotLinked: "That email address already has an account. Sign in with an email link instead.",
};

/** Where a sign-in lands: the page that asks a new person for a username (it passes straight on for everyone else). */
const viaWelcome = (back: string) => `/welcome?next=${encodeURIComponent(back)}`;

/** What is really on the site right now, to show beside the form: a few headlines, and photos members posted. */
async function realContent() {
  const [news, photos] = await Promise.all([
    newsService().headlines(3).catch(() => ({ headlines: [], scoring: false })),
    db.mediaAsset.findMany({
      // (never a picture marked upsetting: Post.sensitive)
      where: { kind: "IMAGE", status: "READY", post: { removedAt: null, parentId: null, sensitive: false } },
      orderBy: { createdAt: "desc" },
      take: 2,
      select: { id: true, altText: true, post: { select: { id: true, type: true, clip: true, headline: true, body: true, location: { select: { name: true } } } } },
    }),
  ]);
  return { headlines: news.headlines, photos };
}

export default async function SignInPage({ searchParams }: PageProps<"/signin">) {
  const query = await searchParams;
  const returnTo = safeReturnPath(query.callbackUrl);
  const session = await auth();
  if (session?.user?.id) redirect(session.user.username ? returnTo : `/welcome?next=${encodeURIComponent(returnTo)}`);
  // (other accounts still signed in on this phone, lib/accounts/on-this-phone.ts: one tap back into any of them)
  const kept = await keptAccounts(tokensIn((await cookies()).get(ACCOUNTS_COOKIE)?.value), null);
  const errorKey = Array.isArray(query.error) ? query.error[0] : query.error;
  const error = errorKey ? ERRORS[errorKey] ?? "Signing in did not work. Please try again." : null;
  const creating = (Array.isArray(query.new) ? query.new[0] : query.new) === "1";
  const signedOutEverywhere = (Array.isArray(query.everywhere) ? query.everywhere[0] : query.everywhere) === "1";
  const { headlines, photos } = await realContent();
  // So that the headlines here are today's: whatever is due is fetched after this page has been sent, never while it
  // waits. (Nothing is asked of anyone when what is kept is still fresh.)
  after(() => newsService().page("top").catch(() => undefined));

  async function requestLink(formData: FormData) {
    "use server";
    const parsed = z.email().max(254).safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
    const back = safeReturnPath(String(formData.get("returnTo") ?? "/"));
    if (!parsed.success) redirect(`/signin?error=email&callbackUrl=${encodeURIComponent(back)}`);
    // A field no person sees or fills: something that fills it is a program, and is told a link was sent when none was.
    if (String(formData.get("website") ?? "").trim()) redirect(`/signin/check-email?email=${encodeURIComponent(parsed.data)}`);
    // A brake on links asked for by the hundred (lib/moderation/limits.ts): so many to one address, so many from one connection.
    const from = addressKey(await headers());
    if (!allowed("signInLink", parsed.data) || (from && !allowed("signInFrom", from))) redirect(`/signin?error=many&callbackUrl=${encodeURIComponent(back)}`);
    // (and, once it is switched on, Cloudflare's check that a person asked: lib/accounts/turnstile.ts)
    if (!(await passedTurnstile(String(formData.get("cf-turnstile-response") ?? "")))) redirect(`/signin?error=person&callbackUrl=${encodeURIComponent(back)}`);
    try {
      await signIn("nodemailer", { email: parsed.data, redirect: false, redirectTo: viaWelcome(back) });
    } catch {
      redirect(`/signin?error=send&callbackUrl=${encodeURIComponent(back)}`);
    }
    redirect(`/signin/check-email?email=${encodeURIComponent(parsed.data)}`);
  }

  async function withGoogle(formData: FormData) {
    "use server";
    await signIn("google", { redirectTo: viaWelcome(safeReturnPath(String(formData.get("returnTo") ?? "/"))) });
  }

  const emailWorks = emailSignInWorks();
  async function withApple(formData: FormData) {
    "use server";
    await signIn("apple", { redirectTo: viaWelcome(safeReturnPath(String(formData.get("returnTo") ?? "/"))) });
  }

  const other = `/signin?${creating ? "" : "new=1&"}callbackUrl=${encodeURIComponent(returnTo)}`;

  return (
    <div className="grid gap-8 lg:min-h-[calc(100dvh-14rem)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-0">
      {/* ---- the form (first on a phone, on the right on a wide screen). On a wide screen it starts just below the
          level of the logo across from it, not half-way down the page, and stays in view as the other side scrolls. */}
      <section aria-labelledby="signin-title" className="flex items-center lg:order-2 lg:items-start lg:border-l lg:border-rule lg:pl-8">
        <div className="w-full max-w-md lg:sticky lg:top-6 lg:mt-[5.5rem]">
          <Link href="/" aria-label="WePeep, home" className="mb-6 inline-block lg:hidden">
            <Logo className="h-9 w-auto" />
          </Link>
          <h1 id="signin-title" className="text-xl font-bold">{creating ? "Create your WePeep account" : "Sign in to WePeep"}</h1>
          {kept.length && !creating ? (
            <div className="mt-4 space-y-2">
              {kept.map((account) => (
                <SwitchAccount key={account.userId} userId={account.userId} className="button min-h-12 w-full justify-start gap-3 rounded-full">
                  <InlineAvatar person={account} size={24} />
                  Continue as @{account.username}
                </SwitchAccount>
              ))}
            </div>
          ) : null}
          {error ? <p role="alert" className="error mt-4">{error}</p> : null}
          {signedOutEverywhere ? <p role="status" className="mt-4 font-semibold text-brand-ink">You are signed out on every device.</p> : null}
          {emailWorks ? (
            <>
              <form action={requestLink} className="mt-4 space-y-3">
                <input type="hidden" name="returnTo" value={returnTo} />
                {/* (a field no person sees or fills: something that fills it is a program) */}
                <div className="sr-only" aria-hidden="true">
                  <label htmlFor="website">Leave this empty</label>
                  <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
                </div>
                <div>
                  <label htmlFor="email" className="sr-only">Email</label>
                  <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} placeholder="Email address" className="field min-h-14 rounded-2xl px-4 text-lg" />
                </div>
                {/* (Cloudflare's check that a person is asking, once it is switched on: lib/accounts/turnstile.ts) */}
                {turnstileOn ? (
                  <>
                    <Script src={TURNSTILE_SCRIPT} strategy="afterInteractive" />
                    <div className="cf-turnstile" data-sitekey={TURNSTILE_SITE_KEY ?? undefined} data-theme="auto" data-size="flexible" />
                  </>
                ) : null}
                <button type="submit" className="button button-primary min-h-12 w-full rounded-full text-lg">
                  {creating ? "Email me a link to get started" : "Email me a sign-in link"}
                </button>
              </form>
              <p className="hint mt-3 text-center">
                {creating
                  ? "No password to choose. Open the link we email you, pick a username (a pseudonym is fine), and you are in."
                  : "No password to remember. We email you a link that signs you in."}
              </p>
            </>
          ) : (
            // (a live site with no mail server yet: a link cannot be sent, so it is not offered)
            <p className="hint mt-4">
              {googleIsConfigured || appleIsConfigured ? null : "Signing in is not available just now. Please come back soon."}
            </p>
          )}
          {googleIsConfigured ? (
            <form action={withGoogle} className="mt-3">
              <input type="hidden" name="returnTo" value={returnTo} />
              <button type="submit" className="button google-button min-h-12 w-full gap-3 rounded-full">
                <GoogleLogo className="h-5 w-5 shrink-0" />
                Continue with Google
              </button>
            </form>
          ) : null}
          {appleIsConfigured ? (
            <form action={withApple} className="mt-3">
              <input type="hidden" name="returnTo" value={returnTo} />
              <button type="submit" className="button apple-button min-h-12 w-full gap-3 rounded-full">
                <AppleLogo className="h-5 w-5 shrink-0" />
                Continue with Apple
              </button>
            </form>
          ) : null}

          {creating ? null : <PasskeySignIn next={viaWelcome(returnTo)} />}

          <div className="mt-8">
            <Link href={other} className="button min-h-12 w-full rounded-full border-brand text-brand-ink">
              {creating ? "I already have an account" : "Create new account"}
            </Link>
          </div>
          <p className="hint mt-6">
            By signing in you agree to the <Link href="/terms" className="link">Terms of Service</Link> and the <Link href="/privacy" className="link">Privacy Policy</Link>. Signing in sets a cookie that keeps you signed in: see the <Link href="/cookies" className="link">Cookie Policy</Link>. Your email is used only to sign you in and is never shown.
          </p>
        </div>
      </section>

      {/* ---- the brand, and what is really on the site today */}
      <section aria-label="About WePeep" className="flex flex-col justify-between gap-8 lg:order-1 lg:pr-8">
        <Link href="/" aria-label="WePeep, home" className="hidden lg:inline-block">
          <Logo className="h-10 w-auto" />
        </Link>

        {headlines.length || photos.length ? (
          <div className="grid gap-3 sm:grid-cols-2" aria-label="On WePeep today">
            {photos.map((photo) => (
              <Link key={photo.id} href={`/post/${photo.post!.id}`} className="card block overflow-hidden hover:border-rule-strong">
                {/* eslint-disable-next-line @next/next/no-img-element -- a photo a member posted, served by this site */}
                <img src={`/media/${photo.id}`} alt={photo.altText ?? ""} loading="lazy" className="h-36 w-full object-cover" />
                <span className="block p-3">
                  <span className="kicker block">{postKind({ ...photo.post!, media: [{ kind: "IMAGE" }] })}{photo.post!.location ? ` ${placeWord(photo.post!.type)} ${photo.post!.location.name}` : ""}</span>
                  <span className="headline mt-1 block text-base">{photo.post!.headline || excerpt(photo.post!.body, 80)}</span>
                </span>
              </Link>
            ))}
            {headlines.map((headline) => (
              <Link key={headline.id} href={`/news/${headline.id}`} className="card block overflow-hidden hover:border-rule-strong">
                {headline.picture ? <NewsPicture id={headline.id} className="h-36 w-full" /> : null}
                <span className="block p-3">
                <span className="kicker block">
                  Newsroom report · {headline.source}
                  {headline.leanLabel ? ` · ${headline.leanLabel}` : ""}
                </span>
                <span className="headline mt-1 block text-base">{headline.title}</span>
                <span className="mt-2 block"><NewsScore reliability={headline.reliability} /></span>
                </span>
              </Link>
            ))}
          </div>
        ) : null}

        <div>
          <p className="headline text-5xl leading-[1.05] sm:text-6xl">
            Reach is earned
            <br />
            by <span className="text-brand-ink">evidence</span>.
          </p>
          <p className="mt-4 max-w-xl text-lg text-ink-soft">
            Report what you saw. Back your claims with evidence. See exactly why each claim, and each news story, is rated the way it is.
          </p>
          <p className="mt-3">
            <Link href="/" className="link">Look around without signing in</Link>
          </p>
        </div>
      </section>
    </div>
  );
}
