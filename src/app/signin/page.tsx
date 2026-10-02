// Sign in: an emailed link, or Google when it is set up. No password to choose, remember or leak.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";

import { auth, googleIsConfigured, signIn } from "@/auth";
import { safeReturnPath } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  email: "Enter a valid email address.",
  Verification: "That sign-in link has expired or was already used. Ask for a new one.",
  Configuration: "Sign-in is not set up correctly on this server. Please try again later.",
  send: "The sign-in email could not be sent. Please try again in a minute.",
};

/** Where a sign-in lands: the page that asks a new person for a username (it passes straight on for everyone else). */
const viaWelcome = (back: string) => `/welcome?next=${encodeURIComponent(back)}`;

export default async function SignInPage({ searchParams }: PageProps<"/signin">) {
  const query = await searchParams;
  const returnTo = safeReturnPath(query.callbackUrl);
  const session = await auth();
  if (session?.user?.id) redirect(session.user.username ? returnTo : `/welcome?next=${encodeURIComponent(returnTo)}`);
  const errorKey = Array.isArray(query.error) ? query.error[0] : query.error;
  const error = errorKey ? ERRORS[errorKey] ?? "Signing in did not work. Please try again." : null;

  async function requestLink(formData: FormData) {
    "use server";
    const parsed = z.email().max(254).safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
    const back = safeReturnPath(String(formData.get("returnTo") ?? "/"));
    if (!parsed.success) redirect(`/signin?error=email&callbackUrl=${encodeURIComponent(back)}`);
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

  return (
    <section className="max-w-md" aria-labelledby="signin-title">
      <h1 id="signin-title" className="headline text-3xl">Sign in</h1>
      <p className="mt-2 text-ink-soft">
        Enter your email and we will send you a link. New here? The same link creates your account. You choose a username next, and it can be a pseudonym.
      </p>
      {error ? <p role="alert" className="error mt-4">{error}</p> : null}
      <form action={requestLink} className="mt-6 space-y-4">
        <input type="hidden" name="returnTo" value={returnTo} />
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} className="field" />
          <p className="hint mt-1">Used only to sign you in. It is never shown to anyone.</p>
        </div>
        <button type="submit" className="button button-primary w-full">Email me a sign-in link</button>
      </form>
      <p className="hint mt-4">
        By signing in you agree to the <Link href="/terms" className="link">Terms of Service</Link> and the <Link href="/privacy" className="link">Privacy Policy</Link>. Signing in sets a cookie that keeps you signed in: see the <Link href="/cookies" className="link">Cookie Policy</Link>.
      </p>
      {googleIsConfigured ? (
        <form action={withGoogle} className="mt-4">
          <input type="hidden" name="returnTo" value={returnTo} />
          <button type="submit" className="button w-full">Continue with Google</button>
        </form>
      ) : null}
    </section>
  );
}
