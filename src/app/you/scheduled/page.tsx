// A person's scheduled posts (lib/posts/scheduled.ts), the soonest first: each can be published now, set for another time, or
// cancelled; one that could not be published at its time says why. Only they see it. In the app only.
import type { Metadata } from "next";

import { ScheduledList } from "@/components/posts/scheduled-list";
import { scheduledOf } from "@/lib/posts/scheduled";
import { requireViewer } from "@/lib/accounts/session";

export const metadata: Metadata = { title: "Scheduled" };
export const dynamic = "force-dynamic";

export default async function ScheduledPage() {
  const viewer = await requireViewer("/you/scheduled");
  const waiting = await scheduledOf(viewer.id);
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="headline text-3xl app:sr-only">Scheduled posts</h1>
      {waiting.length ? (
        <ScheduledList items={waiting.map((item) => ({ ...item, publishAt: item.publishAt.toISOString() }))} />
      ) : (
        <p className="mt-4 text-ink-soft app:mt-0">Nothing is waiting to be published.</p>
      )}
    </div>
  );
}
