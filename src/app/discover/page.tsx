// Local: a map with the news on it (components/maps/news-map.tsx). Each post is a bubble at the centre of its place, never
// where anyone stood, unless its reporter shared that for the post; touching a bubble shows the news from there.
import type { Metadata } from "next";
import Link from "next/link";

import { NewsMap } from "@/components/maps/news-map";
import { db } from "@/lib/db";
import { mapNews, placesOffTheMap } from "@/lib/places/map-news";
import { getViewer } from "@/lib/accounts/session";

export const metadata: Metadata = { title: "Discover", description: "A map of what has been reported, place by place." };
export const dynamic = "force-dynamic";

const chip = "rounded-full border border-rule bg-paper/95 px-3 py-1.5 text-sm shadow-md backdrop-blur";

export default async function LocalPage() {
  const viewer = await getViewer();
  const [news, off, me] = await Promise.all([
    mapNews(),
    placesOffTheMap(),
    // a person's own place is where the map starts (in the app: nobody is signed in on the website)
    viewer ? db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { slug: true, name: true, latitude: true, longitude: true } } } }) : null,
  ]);
  const mine = me?.homeLocation ?? null;
  const home = mine && mine.latitude !== null && mine.longitude !== null ? { latitude: mine.latitude, longitude: mine.longitude } : null;
  /** The person's own place, and the places that have no position on the map (yet): they are still a touch away. */
  const places = (
    <>
      {mine ? (
        <p className={chip} data-acts>
          Your place: <Link href={`/discover/${mine.slug}`} className="link">{mine.name}</Link>
        </p>
      ) : null}
      {off.length ? (
        <p className={chip}>
          Not on the map yet:{" "}
          {off.map((place, index) => (
            <span key={place.slug}>
              {index ? ", " : ""}
              <Link href={`/discover/${place.slug}`} className="link">{place.name}</Link>
            </span>
          ))}
        </p>
      ) : null}
    </>
  );
  const drawn = news.length > 0 || home !== null;
  return (
    <div>
      <h1 className="sr-only">Discover</h1>
      {drawn ? (
        <NewsMap label="Map of the news" news={news} home={home} above={mine || off.length ? places : undefined} />
      ) : (
        <>
          {mine || off.length ? <div className="flex flex-wrap gap-2">{places}</div> : null}
          {off.length ? null : (
            <div className="card mt-5 p-6 text-ink-soft">
              Nothing has been reported from anywhere yet. <Link href="/new?type=LOCAL_ISSUE" className="link hidden app:inline">Report a local issue</Link><Link href="/app" className="link app:hidden">Get the app to report a local issue</Link>.
            </div>
          )}
        </>
      )}
    </div>
  );
}
