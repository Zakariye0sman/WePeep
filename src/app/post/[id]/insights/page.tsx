// A post's Insights (lib/insights.ts): its numbers, for its author only; anyone else finds nothing here. Numbers, never
// who. Opening posts and seeing cards were counted from 18 October 2026 (only clips were watched-counted before).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { fullDate } from "@/lib/format";
import { insightsFor } from "@/lib/insights";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Insights" };
export const dynamic = "force-dynamic";

/** When posts opened and cards seen began to be counted. */
const COUNTED_FROM = new Date("2026-10-18T00:00:00Z");

export default async function InsightsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requireViewer(`/post/${id}/insights`);
  const numbers = await insightsFor(id, viewer.id);
  if (!numbers) notFound();
  const rows: [string, number][] = [
    [numbers.clip ? "Watched" : "Opened", numbers.opened],
    ["Seen in feeds", numbers.seen],
    ["Likes", numbers.likes],
    ["Replies", numbers.replies],
    ...(numbers.clip ? ([["Reposts", numbers.reposts]] as [string, number][]) : []),
    ["Quotes", numbers.quotes],
  ];
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="headline text-3xl app:sr-only">Insights</h1>
      <p className="text-sm">
        <Link href={`/post/${id}`} className="link">← The post</Link>
      </p>
      <dl className="card mt-3 grid grid-cols-2 gap-px overflow-hidden bg-rule" data-insights>
        {rows.map(([label, value], at) => (
          // (an odd number: the last spans the row, so no empty square is left)
          <div key={label} className={`bg-surface p-4 ${rows.length % 2 && at === rows.length - 1 ? "col-span-2" : ""}`}>
            <dt className="text-sm text-ink-soft">{label}</dt>
            <dd className="headline text-3xl tabular-nums">{value.toLocaleString("en")}</dd>
          </div>
        ))}
      </dl>
      <p className="hint mt-3">
        Numbers only, never who; your own looking is not counted.{" "}
        {numbers.since < COUNTED_FROM ? `Opened and seen are counted from ${fullDate(COUNTED_FROM)}.` : `Since you posted it, ${fullDate(numbers.since)}.`}
      </p>
    </div>
  );
}
