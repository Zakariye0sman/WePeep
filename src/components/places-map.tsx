"use client";

// A map of places, drawn with Leaflet over OpenStreetMap tiles that this site serves itself (app/map/tiles), so the
// reader's browser talks to nobody else. Each place is a circle at its centre, sized by how much has been reported
// there; a post whose reporter chose to share an exact position is a small dot. With nothing to show, nothing is drawn.
import "leaflet/dist/leaflet.css";

import { useEffect, useRef } from "react";

import { addMapCredit } from "@/components/map-credit";

export type MapPlace = { slug: string; name: string; latitude: number; longitude: number; posts: number };
export type MapPoint = { id: string; title: string; latitude: number; longitude: number };

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

export function PlacesMap({ places, points = [], className = "h-80", label }: { places: MapPlace[]; points?: MapPoint[]; className?: string; label: string }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!box.current || (places.length === 0 && points.length === 0)) return;
    let map: import("leaflet").Map | null = null;
    let dropCredit = () => {};
    let gone = false;
    void import("leaflet").then((L) => {
      if (gone || !box.current) return;
      map = L.map(box.current, { scrollWheelZoom: false, attributionControl: false, worldCopyJump: true });
      L.tileLayer("/map/tiles/{z}/{x}/{y}.png", { maxZoom: 18 }).addTo(map);
      // (whose data the map is drawn from, in its corner: components/map-credit.ts has the rules it keeps to)
      dropCredit = addMapCredit(L, map);
      const brand = getComputedStyle(document.documentElement).getPropertyValue("--brand").trim() || "#038245";
      const bounds: [number, number][] = [];
      for (const place of places) {
        const radius = Math.min(28, 7 + Math.sqrt(place.posts) * 4);
        L.circleMarker([place.latitude, place.longitude], { radius, color: brand, weight: 2, fillColor: brand, fillOpacity: 0.25 })
          .bindPopup(`<a href="/local/${encodeURIComponent(place.slug)}"><strong>${escapeHtml(place.name)}</strong></a><br>${place.posts} ${place.posts === 1 ? "post" : "posts"}`)
          .addTo(map);
        bounds.push([place.latitude, place.longitude]);
      }
      for (const point of points) {
        L.circleMarker([point.latitude, point.longitude], { radius: 5, color: brand, weight: 2, fillColor: "#ffffff", fillOpacity: 1 })
          .bindPopup(`<a href="/post/${encodeURIComponent(point.id)}">${escapeHtml(point.title)}</a>`)
          .addTo(map);
        bounds.push([point.latitude, point.longitude]);
      }
      if (bounds.length === 1) map.setView(bounds[0], 12);
      else map.fitBounds(bounds, { padding: [30, 30], maxZoom: 13 });
    });
    return () => {
      gone = true;
      dropCredit();
      map?.remove();
    };
  }, [places, points]);

  if (places.length === 0 && points.length === 0) return null;
  return <div ref={box} role="region" aria-label={label} className={`relative z-0 w-full overflow-hidden rounded-xl border border-rule ${className}`} />;
}
