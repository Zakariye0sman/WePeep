// The transparency report (lib/site/transparency.ts): what moderators and verifiers decided, as numbers, never who; and
// under it the public record of each decision (components/moderation/public-record.tsx; one page since 5 November 2026).
import type { Metadata } from "next";

import { PublicRecord } from "@/components/moderation/public-record";
import { REMOVAL_LABEL, REMOVAL_REASONS } from "@/lib/moderation/removal-reasons";
import { transparencyReport, type Period } from "@/lib/site/transparency";

export const metadata: Metadata = { title: "Transparency report" };
export const dynamic = "force-dynamic";

function Rows({ period }: { period: Period }) {
  const rows: [string, number][] = [
    ...REMOVAL_REASONS.map((reason): [string, number] => [`Posts taken down: ${REMOVAL_LABEL[reason]}`, period.removals[reason]]),
    ["Context added to a post by a moderator", period.contextAdded],
    ["Reports and flags upheld", period.flags.upheld],
    ["Reports and flags not upheld", period.flags.notUpheld],
    ["Reports and flags still open", period.flags.open],
    ["Appeals of a label upheld", period.appeals.upheld],
    ["Appeals of a label not upheld", period.appeals.notUpheld],
    ["Complaints from people a post is about: acted on", period.complaints.done],
    ["Complaints not upheld", period.complaints.declined],
    ["Complaints still open", period.complaints.open],
    ["Rights of reply published", period.complaints.repliesPublished],
  ];
  return (
    <table className="mt-2 w-full text-sm">
      <tbody className="divide-y divide-rule">
        {rows.map(([name, count]) => (
          <tr key={name}>
            <th scope="row" className="py-2 pr-3 text-left font-normal">{name}</th>
            <td className="py-2 text-right font-semibold tabular-nums">{count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function TransparencyPage() {
  const { month, ever } = await transparencyReport();
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="headline text-3xl">Transparency report</h1>
      <p className="mt-2 text-ink-soft">What was decided on WePeop, counted from the records as they stand. Numbers only, never who. Each decision to take a post down, with its reason, is in the <a href="#record" className="link">public record</a> below.</p>
      <section className="card mt-5 p-4" aria-labelledby="last-30">
        <h2 id="last-30" className="kicker">The last 30 days</h2>
        <Rows period={month} />
      </section>
      <section className="card mt-5 p-4" aria-labelledby="ever">
        <h2 id="ever" className="kicker">Since WePeop began</h2>
        <Rows period={ever} />
      </section>
      <PublicRecord />
    </div>
  );
}
