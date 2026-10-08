// Clips: short videos of what is happening where people live, one to a screen (lib/clips.ts). Anyone may watch;
// recording one is done in the app (/capture).
import type { Metadata } from "next";
import Link from "next/link";

import { ClipFeed } from "@/components/clip-feed";
import { clipFeed } from "@/lib/clips";
import { db } from "@/lib/db";
import { getViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Clips", description: "Short videos of events and issues where people live, newest first." };
export const dynamic = "force-dynamic";

export default async function ClipsPage({ searchParams }: PageProps<"/clips">) {
  const query = await searchParams;
  const asked = Array.isArray(query.place) ? query.place[0] : query.place;
  const viewer = await getViewer();
  const mine = viewer ? (await db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { slug: true, name: true } } } }))?.homeLocation ?? null : null;
  const place = asked ? await db.location.findUnique({ where: { slug: asked }, select: { slug: true, name: true } }) : null;
  const first = await clipFeed({ viewerId: viewer?.id ?? null, placeSlug: place?.slug ?? null });
  const choice = "rounded-full border-2 px-3 py-1 text-sm font-semibold";

  return (
    <div>
      <h1 className="sr-only">Clips</h1>
      {/* (someone with a place of their own can look at it alone, or at everywhere) */}
      {mine || place ? (
        <nav aria-label="Which clips" className="mb-3 flex gap-2">
          <Link href="/clips" aria-current={place ? undefined : "page"} className={`${choice} ${place ? "border-transparent text-ink-soft" : "border-brand text-brand-ink"}`}>Everywhere</Link>
          {[place, mine]
            .filter((one, index, all): one is { slug: string; name: string } => one !== null && all.findIndex((other) => other?.slug === one.slug) === index)
            .map((one) => (
              <Link key={one.slug} href={`/clips?place=${encodeURIComponent(one.slug)}`} aria-current={place?.slug === one.slug ? "page" : undefined} className={`${choice} ${place?.slug === one.slug ? "border-brand text-brand-ink" : "border-transparent text-ink-soft"}`}>
                {one.name}
              </Link>
            ))}
        </nav>
      ) : null}
      {/* (keyed by the place: choosing another starts the feed afresh) */}
      <ClipFeed key={place?.slug ?? "everywhere"} initial={first} signedIn={viewer !== null} place={place?.slug ?? null} />
    </div>
  );
}
