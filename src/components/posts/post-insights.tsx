// One post's numbers (lib/posts/insights.ts), for its author only, at the top of their Insights (app/you/dashboard) when
// they open them from the post. Numbers, never who. Opening posts and seeing cards were counted from 18 October 2026
// (only clips were watched-counted before).
import Link from "next/link";

import { insightsFor } from "@/lib/posts/insights";
import { excerpt, fullDate } from "@/lib/site/format";

/** When posts opened and cards seen began to be counted. */
const COUNTED_FROM = new Date("2026-10-18T00:00:00Z");

export async function PostInsights({ postId, viewerId, title }: { postId: string; viewerId: string; title: { headline: string | null; body: string } }) {
  const numbers = await insightsFor(postId, viewerId);
  if (!numbers) return null;
  const rows: [string, number][] = [
    [numbers.clip ? "Watched" : "Opened", numbers.opened],
    ["Seen in feeds", numbers.seen],
    ["Likes", numbers.likes],
    ["Replies", numbers.replies],
    ...(numbers.clip ? ([["Reposts", numbers.reposts]] as [string, number][]) : []),
    ["Quotes", numbers.quotes],
  ];
  return (
    <section id="insights" aria-labelledby="insights-title" className="mt-3 scroll-mt-20">
      <h2 id="insights-title" className="font-semibold">
        <Link href={`/post/${postId}`} className="hover:underline">{title.headline || excerpt(title.body, 70)}</Link>
      </h2>
      <dl className="card mt-2 grid grid-cols-2 gap-px overflow-hidden bg-rule" data-insights>
        {rows.map(([label, value], at) => (
          // (an odd number: the last spans the row, so no empty square is left)
          <div key={label} className={`bg-surface p-4 ${rows.length % 2 && at === rows.length - 1 ? "col-span-2" : ""}`}>
            <dt className="text-sm text-ink-soft">{label}</dt>
            <dd className="headline text-3xl tabular-nums">{value.toLocaleString("en")}</dd>
          </div>
        ))}
      </dl>
      <p className="hint mt-2">
        Numbers only, never who; your own looking is not counted.{" "}
        {numbers.since < COUNTED_FROM ? `Opened and seen are counted from ${fullDate(COUNTED_FROM)}.` : `Since you posted it, ${fullDate(numbers.since)}.`}
      </p>
    </section>
  );
}
