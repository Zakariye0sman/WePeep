// What is on this device and not yet on the site: reports written with no connection (lib/outbox). The list is read
// from the device by the browser; the site has no record of it until it is sent.
import type { Metadata } from "next";
import Link from "next/link";

import { OutboxList } from "@/components/outbox";
import { getViewer } from "@/lib/session";

export const metadata: Metadata = { title: "On this device", description: "Reports written with no connection, kept on this device until they are published." };
export const dynamic = "force-dynamic";

export default async function OutboxPage() {
  const viewer = await getViewer();
  return (
    <div className="max-w-2xl">
      <h1 className="headline text-3xl">On this device</h1>
      <p className="mt-3 text-ink-soft">
        What you wrote with no connection waits here, and is published once there is one.
      </p>
      {viewer ? null : (
        <p className="mt-3 rounded-lg border border-rule-strong bg-raised p-3">
          <Link href="/signin?callbackUrl=%2Foutbox" className="link font-semibold">Sign in</Link> to publish what is waiting.
        </p>
      )}
      <OutboxList viewerId={viewer?.id ?? null} />
      <p className="hint mt-6">
        Until it is published, a report is only on this device: deleting it here, or clearing this site&apos;s data in the browser, removes it for good. Location and device details are removed from its files when they reach the site, as with every upload.
      </p>
    </div>
  );
}
