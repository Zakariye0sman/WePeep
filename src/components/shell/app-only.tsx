"use client";

// The website is for looking around; signing in and everything a person does (reporting, replying, messages,
// settings) is in the app (the owner's decision, 4 October 2026).
//
// The installed app and the website are the same pages at the same address, and a server cannot tell which of the two
// asked for a page: only the page itself knows whether it is running as the installed app (lib/site/app.ts: APP_BOOT puts
// data-app on <html> before anything is drawn). So this is done in the page, by CSS:
//   - a part of the site that is for acting (lib/site/app.ts: isAppOnly) is shown in the app, and on the website its place
//     is taken by a line saying it is in the app, with "Get the app";
//   - a control that acts, on a page anyone may read (Like, Reply, Follow, attach evidence), carries `data-acts` and is
//     not shown on the website (globals.css).
import Link from "next/link";
import { usePathname } from "next/navigation";

import { isAppOnly } from "@/lib/site/app";

/** What the website shows in place of a part of Prosophic that is in the app. */
function InTheApp({ signingIn }: { signingIn: boolean }) {
  return (
    <section aria-labelledby="in-the-app" data-in-the-app className="mx-auto max-w-md py-10 text-center app:hidden">
      {/* eslint-disable-next-line @next/next/no-img-element -- the app's own icon, a small picture served by this site */}
      <img src="/icons/icon-192.png" alt="" width={72} height={72} className="mx-auto h-[4.5rem] w-[4.5rem] rounded-[22%] border border-rule" />
      {/* (a heading to a screen reader, but not an <h1> element: in the app this line is in the page unseen, and the
          words read out when a screen is opened are taken from the page's first <h1>, which must be the screen's own) */}
      <p id="in-the-app" role="heading" aria-level={1} className="headline mt-5 text-3xl">{signingIn ? "Signing in is in the app" : "This is in the Prosophic app"}</p>
      <p className="mt-3 text-ink-soft">
        On the website you can look around: the reports, the clips and the news are all here to read. To sign in, report something, reply or send a message, get the app.
      </p>
      <p className="mt-6 flex flex-wrap justify-center gap-3">
        <Link href="/app" className="button button-primary min-h-12 px-6">Get the app</Link>
        <Link href="/" className="button min-h-12 px-6">Keep looking around</Link>
      </p>
    </section>
  );
}

/** Around every page: a page that is for acting is shown in the app only. Any other page is shown as it is. */
export function AppOnlyGate({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (!isAppOnly(path)) return <>{children}</>;
  return (
    <>
      <div className="hidden app:block">{children}</div>
      <InTheApp signingIn={path === "/signin" || path.startsWith("/signin/")} />
    </>
  );
}

/**
 * Where a page anyone may read asks a visitor to sign in before acting: in the app a way to sign in, on the website
 * the way to the app.
 */
export function SignInOrGetApp({ returnTo, className = "link", appClassName }: { returnTo: string; className?: string; appClassName?: string }) {
  return (
    <>
      <Link href={`/signin?callbackUrl=${encodeURIComponent(returnTo)}`} className={`${className} hidden app:inline-flex`}>Sign in</Link>
      <Link href="/app" className={`${appClassName ?? className} app:hidden`}>Get the app</Link>
    </>
  );
}
