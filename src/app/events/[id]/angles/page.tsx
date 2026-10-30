// Every video of an event, together, on one clock (components/events/angle-viewer.tsx; lib/events/angles.ts).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AngleViewer } from "@/components/events/angle-viewer";
import { db } from "@/lib/db";
import { anglesOf } from "@/lib/events/angles";

export const metadata: Metadata = { title: "The angles" };
export const dynamic = "force-dynamic";

export default async function AnglesPage({ params }: PageProps<"/events/[id]/angles">) {
  const { id } = await params;
  const incident = await db.incident.findUnique({ where: { id }, select: { id: true, title: true } });
  if (!incident) notFound();
  const angles = await anglesOf(incident.id);
  return (
    <div className="max-w-3xl">
      <p className="text-sm"><Link href={`/events/${incident.id}`} className="link">← {incident.title}</Link></p>
      <h1 className="headline mt-3 text-3xl">The angles</h1>
      <p className="hint mt-1">Every video of it, on one clock: swipe to another angle and it opens at the same moment.</p>
      <div className="mt-4">
        {angles.length ? <AngleViewer angles={angles} /> : <p className="text-ink-soft">No videos of it yet.</p>}
      </div>
    </div>
  );
}
