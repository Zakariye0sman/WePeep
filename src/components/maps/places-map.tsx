"use client";

// A place's own small map: the place as a circle at its centre, sized by how much has been reported there, and each
// post whose reporter chose to share an exact position as a small dot (which leads to the post). With nothing to
// show, nothing is drawn.
//
// It is Mapbox's map, in the owner's Mapbox Studio style (maps/mapbox-engine.ts, lib/places/map-provider.ts), and
// nothing else (the owner, 8 November 2026): with no token, or no connection, there is no map.
import { useOnline } from "@/components/composer/outbox";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { mapboxMaps } from "@/lib/places/map-provider";

export type MapPlace = { slug: string; name: string; latitude: number; longitude: number; posts: number };
export type MapPoint = { id: string; title: string; latitude: number; longitude: number };

/** How big a place's circle is, in pixels across: more posts, a bigger circle, within limits. */
const circleOf = (posts: number) => Math.round(2 * Math.min(28, 7 + Math.sqrt(posts) * 4));
const POINT = 12;

function openMapbox(element: HTMLElement, places: MapPlace[], points: MapPoint[], go: (href: string) => void, failed: () => void) {
  let gone = false;
  let undo = () => {};
  const all = [...places, ...points];
  void import("@/components/maps/mapbox-engine")
    .then(({ openMapbox: open, ITS_ZOOM }) => (gone ? null : open(element, { center: all[0], zoom: 12, cooperative: true, failed }).then((opened) => ({ opened, ITS_ZOOM }))))
    .then((done) => {
      if (!done) return;
      const { opened, ITS_ZOOM } = done;
      if (gone) return opened.destroy();
      opened.mark([
        ...places.map((place) => ({ ...place, html: "", className: "place-area", size: circleOf(place.posts), name: `${place.name}: ${place.posts} ${place.posts === 1 ? "post" : "posts"}` })),
        ...points.map((point) => ({ ...point, html: "", className: "place-point", size: POINT, name: point.title, onPress: () => go(`/post/${encodeURIComponent(point.id)}`) })),
      ]);
      if (all.length > 1) {
        const bounds = new opened.mapboxgl.LngLatBounds();
        for (const spot of all) bounds.extend([spot.longitude, spot.latitude]);
        opened.map.fitBounds(bounds, { padding: 30, maxZoom: 13 + ITS_ZOOM, duration: 0 });
      }
      undo = () => opened.destroy();
    })
    .catch(() => {
      if (!gone) failed();
    });
  return () => {
    gone = true;
    undo();
  };
}

export function PlacesMap({ places, points = [], className = "h-80", label }: { places: MapPlace[]; points?: MapPoint[]; className?: string; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();
  /** The map could not be shown (Mapbox refused the site's token): then there is none. */
  const [broken, setBroken] = useState(false);
  const online = useOnline();

  useEffect(() => {
    if (!box.current || (places.length === 0 && points.length === 0)) return;
    const go = (href: string) => router.push(href);
    const failed = () => setBroken(true);
    if (!mapboxMaps || !online) return;
    return openMapbox(box.current, places, points, go, failed);
  }, [places, points, router, online]);

  if (broken || !mapboxMaps || !online || (places.length === 0 && points.length === 0)) return null;
  return <div ref={box} role="region" aria-label={label} data-no-pull className={`relative z-0 w-full overflow-hidden rounded-xl border border-rule ${className}`} />;
}
