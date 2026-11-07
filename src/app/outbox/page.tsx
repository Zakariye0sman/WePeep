// Drafts (the owner, 5 November 2026: too many ways to do the same thing; "Scheduled posts" and "On this device"
// were two pages): what a person has written that is not on the site yet.
//   - Scheduled (lib/posts/scheduled.ts), the soonest first: each can be published now, set for another time, or
//     cancelled; one that could not be published at its time says why. Only they see it.
//   - On this device: reports written with no connection (lib/outbox). The list is read from the device by the browser;
//     the site has no record of it until it is sent.
import type { Metadata } from "next";
import Link from "next/link";

import { OutboxList } from "@/components/composer/outbox";
import { ScheduledList } from "@/components/posts/scheduled-list";
import { getViewer } from "@/lib/accounts/session";
import { scheduledOf } from "@/lib/posts/scheduled";

export const metadata: Metadata = { title: "Drafts", description: "Scheduled posts, and reports written with no connection, kept on this device until they are published." };
export const dynamic = "force-dynamic";

export default async function OutboxPage() {
  const viewer = await getViewer();
  const waiting = viewer ? await scheduledOf(viewer.id) : [];
  return (
    <div className="max-w-2xl">
      {/* (one name, the one people know: it was "Not posted yet" on You and "Drafts" on a profile until 7 November 2026) */}
      <h1 className="headline text-3xl">Drafts</h1>
      {viewer ? (
        <section id="scheduled" aria-labelledby="scheduled-title" className="mt-6 scroll-mt-20">
          <h2 id="scheduled-title" className="headline text-xl">Scheduled</h2>
          {waiting.length ? (
            <ScheduledList items={waiting.map((item) => ({ ...item, publishAt: item.publishAt.toISOString() }))} />
          ) : (
            <p className="mt-2 text-ink-soft">Nothing is waiting to be published.</p>
          )}
        </section>
      ) : (
        <p className="mt-3 rounded-2xl bg-surface p-3">
          <Link href="/signin?callbackUrl=%2Foutbox" className="link font-semibold">Sign in</Link> to publish what is waiting.
        </p>
      )}
      <section id="on-this-device" aria-labelledby="device-title" className="mt-8 scroll-mt-20">
        <h2 id="device-title" className="headline text-xl">On this device</h2>
        <OutboxList viewerId={viewer?.id ?? null} />
        <p className="hint mt-6">
          Until it is published, a report is only on this device: deleting it here, or clearing this site&apos;s data in the browser, removes it for good. Location and device details are removed from its files when they reach the site, as with every upload.
        </p>
      </section>
    </div>
  );
}
