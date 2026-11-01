// A teen's account waits here until a parent or guardian has agreed (lib/accounts/teens.ts): the code to give them, and
// where they use it. Until then the account can do nothing (lib/accounts/session.ts). Once they have, setting up goes on.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { auth, signOut } from "@/auth";
import { stepHref } from "@/lib/accounts/onboarding";
import { safeReturnPath } from "@/lib/accounts/session";
import { parentCodeFor, shownCode } from "@/lib/accounts/teens";

export const metadata: Metadata = { title: "Ask a parent" };
export const dynamic = "force-dynamic";

export default async function AskAParentPage({ searchParams }: PageProps<"/welcome/parent">) {
  const next = safeReturnPath((await searchParams).next);
  const session = await auth();
  if (!session?.user?.id) redirect("/signin");
  if (!session.user.username) redirect("/welcome");
  if (!session.user.awaitingParent) redirect(stepHref("profile", next));
  const code = await parentCodeFor(session.user.id);
  return (
    <section className="rise-in mx-auto max-w-md" aria-labelledby="parent-title">
      <h1 id="parent-title" className="headline text-3xl">Ask a parent</h1>
      <p className="mt-2 text-ink-soft">A parent or guardian needs to agree before you can use Prosophic.</p>
      <ol className="mt-5 list-decimal space-y-1 pl-5">
        <li>They join Prosophic on their own phone, or sign in.</li>
        <li>They open You, then Family.</li>
        <li>They type this code:</li>
      </ol>
      {code ? <p className="mt-3 rounded-2xl bg-surface p-4 text-center font-mono text-2xl font-semibold tracking-widest" data-parent-code>{shownCode(code)}</p> : null}
      <p className="hint mt-2">It lasts seven days. They can see how long you use the app and set limits. They cannot read your messages.</p>
      <Link href={`/welcome/parent?next=${encodeURIComponent(next)}`} className="button button-primary mt-5 w-full">They have agreed</Link>
      <form
        className="mt-2"
        action={async () => {
          "use server";
          await signOut({ redirectTo: "/" });
        }}
      >
        <button type="submit" className="button button-quiet w-full">Sign out</button>
      </form>
    </section>
  );
}
