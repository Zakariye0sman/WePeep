// The reporters covering a place (lib/social/directory.ts): who reported from it, or near it, lately, with their records.
// Trust first: verified reports, then accuracy, then the latest report; never how much anyone posts or how many follow them.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Avatar } from "@/components/people/avatar";
import { VerifiedMark } from "@/components/people/verified-mark";
import { db } from "@/lib/db";
import { REPORTER_TYPE_WORDS, type ReporterType } from "@/lib/accounts/record";
import { getViewer } from "@/lib/accounts/session";
import { DIRECTORY_DAYS, reportersNear } from "@/lib/social/directory";
import { plural, timeAgo } from "@/lib/site/format";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/discover/[place]/reporters">): Promise<Metadata> {
  const { place: slug } = await params;
  const place = await db.location.findUnique({ where: { slug }, select: { name: true } });
  return { title: place ? `Reporters in ${place.name}` : "Reporters" };
}

export default async function ReportersPage({ params }: PageProps<"/discover/[place]/reporters">) {
  const { place: slug } = await params;
  const place = await db.location.findUnique({ where: { slug }, select: { id: true, slug: true, name: true } });
  if (!place) notFound();
  const viewer = await getViewer();
  const now = new Date();
  const reporters = await reportersNear(place.id, viewer?.id ?? null, now);

  return (
    <div className="mx-auto max-w-2xl">
      <p className="text-sm text-ink-soft"><Link href={`/discover/${place.slug}`} className="hover:text-ink hover:underline">{place.name}</Link></p>
      <h1 className="headline text-3xl">Reporters covering {place.name}</h1>
      <p className="mt-2 text-ink-soft">Who reported from {place.name} or nearby in the last {DIRECTORY_DAYS} days, the most verified reports first, then the most accurate. Anonymous reports are never counted here.</p>
      {reporters.length === 0 ? (
        <div className="card mt-5 p-6 text-ink-soft">Nobody has reported from here lately.</div>
      ) : (
        <ol className="mt-5 space-y-3" data-directory>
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
    </div>
  );
}
