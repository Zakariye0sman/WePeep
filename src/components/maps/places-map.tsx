"use client";

// A place's own small map: the place as a circle at its centre, sized by how much has been reported there, and each
// post whose reporter chose to share an exact position as a small dot (which leads to the post). With nothing to
// show, nothing is drawn.
//
// It is Mapbox's map, in the owner's Mapbox Studio style, once the site has a Mapbox token (maps/mapbox-engine.ts);
// Google's once the site has a key for it (lib/places/map-provider.ts, maps/google.ts); otherwise Leaflet over OpenStreetMap
// tiles that this site serves itself (app/map/tiles), so the reader's browser talks to nobody else.
import "leaflet/dist/leaflet.css";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { escapeHtml } from "@/components/maps/bubble";
import { addMapCredit } from "@/components/maps/map-credit";
import { googleMaps, mapboxMaps } from "@/lib/places/map-provider";

export type MapPlace = { slug: string; name: string; latitude: number; longitude: number; posts: number };
export type MapPoint = { id: string; title: string; latitude: number; longitude: number };

/** How big a place's circle is, in pixels across: more posts, a bigger circle, within limits. */
const circleOf = (posts: number) => Math.round(2 * Math.min(28, 7 + Math.sqrt(posts) * 4));
const POINT = 12;

function openLeaflet(element: HTMLElement, places: MapPlace[], points: MapPoint[]) {
  let gone = false;
  let undo = () => {};
  void import("leaflet").then((L) => {
    if (gone) return;
    const map = L.map(element, { scrollWheelZoom: false, attributionControl: false, worldCopyJump: true });
    L.tileLayer("/map/tiles/{z}/{x}/{y}.png", { maxZoom: 18 }).addTo(map);
    // (whose data the map is drawn from, in its corner: components/maps/map-credit.ts has the rules it keeps to)
    const dropCredit = addMapCredit(L, map);
    const brand = getComputedStyle(document.documentElement).getPropertyValue("--brand").trim() || "#038245";
    const bounds: [number, number][] = [];
    for (const place of places) {
      L.circleMarker([place.latitude, place.longitude], { radius: circleOf(place.posts) / 2, color: brand, weight: 2, fillColor: brand, fillOpacity: 0.25 })
        .bindPopup(`<a href="/discover/${encodeURIComponent(place.slug)}"><strong>${escapeHtml(place.name)}</strong></a><br>${place.posts} ${place.posts === 1 ? "post" : "posts"}`)
        .addTo(map);
      bounds.push([place.latitude, place.longitude]);
    }
    for (const point of points) {
      L.circleMarker([point.latitude, point.longitude], { radius: POINT / 2 - 1, color: brand, weight: 2, fillColor: "#ffffff", fillOpacity: 1 })
        .bindPopup(`<a href="/post/${encodeURIComponent(point.id)}">${escapeHtml(point.title)}</a>`)
        .addTo(map);
      bounds.push([point.latitude, point.longitude]);
    }
    if (bounds.length === 1) map.setView(bounds[0], 12);
    else map.fitBounds(bounds, { padding: [30, 30], maxZoom: 13 });
    undo = () => {
      dropCredit();
      map.remove();
    };
  });
  return () => {
    gone = true;
    undo();
  };
}

function openGoogle(element: HTMLElement, places: MapPlace[], points: MapPoint[], go: (href: string) => void, failed: () => void) {
  let gone = false;
  let undo = () => {};
  const all = [...places, ...points];
  void import("@/components/maps/google")
    .then(({ openGoogleMap }) => (gone ? null : openGoogleMap(element, { center: all[0], zoom: 12, gestures: "cooperative", failed })))
    .then((opened) => {
      if (!opened) return;
      if (gone) return opened.destroy();
      const { maps, map, layer } = opened;
      layer.build([
        ...places.map((place) => ({ ...place, html: "", className: "place-area", size: circleOf(place.posts), name: `${place.name}: ${place.posts} ${place.posts === 1 ? "post" : "posts"}` })),
        ...points.map((point) => ({ ...point, html: "", className: "place-point", size: POINT, name: point.title, onPress: () => go(`/post/${encodeURIComponent(point.id)}`) })),
      ]);
      if (all.length > 1) {
        const bounds = new maps.LatLngBounds();
        for (const spot of all) bounds.extend({ lat: spot.latitude, lng: spot.longitude });
        map.fitBounds(bounds, 30);
        maps.event.addListenerOnce(map, "idle", () => {
          if ((map.getZoom() ?? 0) > 13) map.setZoom(13);
        });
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
  /** The map could not be shown (Mapbox or Google refused the site's key): then there is none. */
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    if (!box.current || (places.length === 0 && points.length === 0)) return;
    const go = (href: string) => router.push(href);
    const failed = () => setBroken(true);
    if (mapboxMaps) return openMapbox(box.current, places, points, go, failed);
    return googleMaps ? openGoogle(box.current, places, points, go, failed) : openLeaflet(box.current, places, points);
  }, [places, points, router]);

  if (broken || (places.length === 0 && points.length === 0)) return null;
  return <div ref={box} role="region" aria-label={label} data-no-pull className={`relative z-0 w-full overflow-hidden rounded-xl border border-rule ${className}`} />;
}
