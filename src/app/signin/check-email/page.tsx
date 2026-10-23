import type { Metadata } from "next";
import Link from "next/link";

import { Logo } from "@/components/shell/logo";
import { devMailAllowed, latestDevMail } from "@/lib/accounts/dev-mail";

export const metadata: Metadata = { title: "Check your email" };

export default async function CheckEmailPage({ searchParams }: PageProps<"/signin/check-email">) {
  const query = await searchParams;
  const email = (Array.isArray(query.email) ? query.email[0] : query.email) ?? "";
  // On a developer's machine with no mail server, the link is shown here instead of being sent. Never in production.
  const devMail = email && devMailAllowed() ? await latestDevMail(email) : null;
  return (
    <section className="max-w-md" aria-labelledby="check-title">
      <Link href="/" aria-label="Prosophic, home" className="mb-6 inline-block"><Logo className="h-12 w-12" /></Link>
      <h1 id="check-title" className="headline text-3xl">Check your email</h1>
      <p className="mt-2 text-ink-soft">
        A sign-in link is on its way{email ? <> to <strong className="text-ink">{email}</strong></> : null}. It works once, for 15 minutes. Check your junk folder if it does not arrive.
      </p>
      {devMail ? (
        <div className="card mt-6 p-4">
          <p className="kicker">Development only</p>
          <p className="mt-1 text-sm text-ink-soft">No mail server is configured, so nothing was sent. The link is here and in the terminal.</p>
          <a id="dev-signin-link" href={devMail.url} className="button button-primary mt-3">Open the sign-in link</a>
        </div>
      ) : null}
      <p className="mt-6"><Link href="/signin" className="link">Use a different email</Link></p>
    </section>
  );
}
