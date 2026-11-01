// Under 13, nobody may join (lib/accounts/teens.ts). Nothing typed was kept: the account they had just begun is gone.
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Prosophic", robots: { index: false } };

export default function TooYoungPage() {
  return (
    <section className="rise-in mx-auto max-w-md py-8 text-center">
      <h1 className="headline text-3xl">You cannot join Prosophic yet</h1>
      <p className="mt-3 text-ink-soft">Nothing you typed has been kept.</p>
      <Link href="/" className="button mt-6">Look around</Link>
    </section>
  );
}
