// The reporters covering a place (lib/social/directory.ts): who reported from it, or near it, lately, with their records.
// Trust first: verified reports, then accuracy, then the latest report; never how much anyone posts or how many follow them.
// On the place's own page since 5 November 2026 (fewer screens), worked out only when asked for (?reporters=1).
import Link from "next/link";

import { Avatar } from "@/components/people/avatar";
import { VerifiedMark } from "@/components/people/verified-mark";
import { REPORTER_TYPE_WORDS, type ReporterType } from "@/lib/accounts/record";
import { DIRECTORY_DAYS, reportersNear } from "@/lib/social/directory";
import { plural, timeAgo } from "@/lib/site/format";

export async function PlaceReporters({ place, viewerId }: { place: { id: string; name: string }; viewerId: string | null }) {
  const now = new Date();
  const reporters = await reportersNear(place.id, viewerId, now);

  return (
    <section id="reporters" aria-labelledby="reporters-title" className="mt-6 scroll-mt-20">
      <h2 id="reporters-title" className="headline text-2xl">Reporters covering {place.name}</h2>
      <p className="mt-2 text-ink-soft">Who reported from {place.name} or nearby in the last {DIRECTORY_DAYS} days, the most verified reports first, then the most accurate. Anonymous reports are never counted here.</p>
      {reporters.length === 0 ? (
        <div className="card mt-6 p-6 text-ink-soft">Nobody has reported from here lately.</div>
      ) : (
        <ol className="mt-6 space-y-3" data-directory>
          {reporters.map((one) => (
            <li key={one.id} className="card flex items-center gap-3 p-4">
              <Avatar person={one} size={48} />
              <span className="min-w-0 flex-1">
                <Link href={`/u/${one.username}`} className="font-semibold hover:underline">
                  {one.displayName || `@${one.username}`}
                  {one.verifiedAs ? <VerifiedMark as={one.verifiedAs} /> : null}
                </Link>
                <span className="block text-sm text-ink-soft">
                  {one.reporterType ? `${REPORTER_TYPE_WORDS[one.reporterType as ReporterType]} · ` : ""}
                  {plural(one.reportsHere, "report")} here, the latest {timeAgo(one.latest, now)}
                </span>
                <span className="block text-sm">
                  {plural(one.verified, "verified report")} · {one.accuracy === null ? "accuracy not checked yet" : `${one.accuracy}% accurate`}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
