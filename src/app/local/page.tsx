// Every place that has been reported from: on a map (each place at its centre, never where anyone stood) and as a list.
import type { Metadata } from "next";
import Link from "next/link";

import { PlacesMap } from "@/components/places-map";
import { db } from "@/lib/db";
import { plural, timeAgo } from "@/lib/format";
import { getViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Local" };
export const dynamic = "force-dynamic";

export default async function PlacesPage() {
  const now = new Date();
  const places = await db.location.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      slug: true,
      name: true,
      region: true,
      country: true,
      latitude: true,
      longitude: true,
      _count: { select: { posts: { where: { parentId: null, removedAt: null } } } },
      posts: { where: { parentId: null, removedAt: null }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
    },
  });
  const active = places.filter((place) => place._count.posts > 0);
  // a person's own place leads the page (in the app: nobody is signed in on the website)
  const viewer = await getViewer();
  const mine = viewer ? (await db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { slug: true, name: true } } } }))?.homeLocation ?? null : null;
  return (
    <div className="max-w-3xl">
      <p className="kicker">Local</p>
      <h1 className="headline text-3xl">Places</h1>
      <p className="mt-2 text-ink-soft">Reports are tagged to a town, city or neighbourhood. Choose a place to see what has been reported there.</p>
      {viewer ? (
        <p className="card mt-4 p-4" data-acts>
          {mine ? (
            <>Your place: <Link href={`/local/${mine.slug}`} className="link">{mine.name}</Link></>
          ) : (
            <>You have not chosen your place. <Link href="/settings" className="link">Choose it in Settings</Link>, or open a place below and make it yours.</>
          )}
        </p>
      ) : null}
      <div className="mt-5">
        <PlacesMap
          label="Map of the places reported from"
          places={active
            .filter((place) => place.latitude !== null && place.longitude !== null)
            .map((place) => ({ slug: place.slug, name: place.name, latitude: place.latitude!, longitude: place.longitude!, posts: place._count.posts }))}
        />
      </div>
      <p className="hint mt-2">Each circle is the centre of a place, never where a reporter stood. A place appears on the map a little while after its first report.</p>
      {active.length ? (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {active.map((place) => (
            <li key={place.id}>
              <Link href={`/local/${place.slug}`} className="card block p-4 hover:border-rule-strong">
                <span className="headline block text-xl">{place.name}</span>
                {place.region || place.country ? <span className="block text-sm text-ink-soft">{[place.region, place.country].filter(Boolean).join(", ")}</span> : null}
                <span className="mt-1 block text-sm text-ink-soft">
                  {plural(place._count.posts, "post")}
                  {place.posts[0] ? ` · latest ${timeAgo(place.posts[0].createdAt, now)}` : ""}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="card mt-5 p-6 text-ink-soft">
          Nothing has been reported from anywhere yet. <Link href="/new?type=LOCAL_ISSUE" className="link hidden app:inline">Report a local issue</Link><Link href="/app" className="link app:hidden">Get the app to report a local issue</Link>.
        </div>
      )}
    </div>
  );
}
