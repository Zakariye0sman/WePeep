"use client";

// What a screen shows when it breaks, in place of the framework's bare message: people open this during emergencies, so
// it says plainly what happened and what to do next, and the rest of the app (its bar, the panic button) stays there.
//
// Peeper, confused, above it (the owner, 12 November 2026): an error is not an emergency screen, and Peeper says nothing.
import Link from "next/link";
import { useEffect } from "react";

import { Peeper } from "@/components/peeper/peeper";

export default function ScreenError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <section className="max-w-md" data-screen-error>
      <Peeper mood="confused" size={120} className="mb-4" />
      <h1 className="headline text-3xl">This screen did not load</h1>
      <p className="mt-2 text-ink-soft">Something went wrong on our side, not yours. It often works the second time.</p>
      <p className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="button button-primary" onClick={() => retry()}>Try again</button>
        <Link href="/" className="button">Go to Home</Link>
      </p>
    </section>
  );
}
