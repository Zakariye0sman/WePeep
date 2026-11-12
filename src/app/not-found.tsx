// A page that is not there: Peeper, confused (the owner, 12 November 2026: "Error or 404: Peeper looking confused, eyes in
// different directions").
import Link from "next/link";

import { Peeper } from "@/components/peeper/peeper";

export default function NotFound() {
  return (
    <section className="max-w-md">
      <Peeper mood="confused" size={120} peek playful className="mb-4" />
      <h1 className="headline text-3xl">Nothing at this address</h1>
      <p className="mt-2 text-ink-soft">The page may have moved, or the link may be mistyped.</p>
      <p className="mt-4">
        <Link href="/" className="button button-primary">Go to Home</Link>
      </p>
    </section>
  );
}
