"use client";

// The Local page: a map with the news on it, read the way people read the maps in the apps they know. Each bubble is
// the newest post at that spot (its picture, or its video's first moment), with how many posts are there; touching
// one opens the news from there, beside the map on a wide screen and over its foot on a phone. A slider sets how far
// the map reaches from its middle, which is how it is brought closer or taken further out (two fingers, or a mouse's
// wheel, do the same and the slider follows).
//
// Where a bubble sits is decided on the server (lib/places/map-news.ts): the centre of the post's place, unless its
// reporter shared exactly where it was. The numbers are in lib/news-map.ts. The map is drawn with Leaflet over
// OpenStreetMap tiles that this site serves itself (app/map/tiles), so the reader's browser talks to nobody else,
// and in Prosophic's own colours (globals.css: "Maps").
import "leaflet/dist/leaflet.css";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { FeedVideos } from "@/components/feed-videos";
import { plural, timeAgo } from "@/lib/format";
import { bubbleName, bubblesAt, onePlace, radiusAt, radiusLabel, radiusShown, SLIDER_STEPS, startView, stepFor, usesMiles, zoomFor, type Bubble, type MapNews, type Position } from "@/lib/news-map";

/** How wide a bubble is on the screen, in pixels. */
const BUBBLE = 56;
/** From this width the news opens beside the map; on anything narrower, over its foot. */
const BESIDE = "(min-width: 768px)";

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
const never = () => () => {};

/** A post with no picture: a sheet of writing. */
const WRITING = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5"/></svg>';

/** What is inside a bubble's marker (Leaflet draws it, so it is written out and not React's). */
function bubbleHtml(bubble: Bubble): string {
  const [first] = bubble.news;
  // (a small picture made by the site, of a picture or of a video's first moment: app/media/[id]/small)
  const face = first.media ? `<img src="/media/${encodeURIComponent(first.media.id)}/small" alt="" draggable="false">` : WRITING;
  const count = bubble.news.length > 1 ? `<span class="news-bubble-count">${bubble.news.length > 99 ? "99+" : bubble.news.length}</span>` : "";
  const place = onePlace(bubble.news);
  return `<span class="news-bubble-face">${face}</span>${count}${place ? `<span class="news-bubble-name">${escapeHtml(place.name)}</span>` : ""}`;
}

/**
 * `home`: the place of the person looking, where the map then starts. `above`: what is shown along the top of the
 * map (the page's own, drawn on the server). With no news that has a position and no home, nothing is drawn.
 */
export function NewsMap({ news, home, label, above }: { news: MapNews[]; home: Position | null; label: string; above?: React.ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const held = useRef<{ L: typeof import("leaflet"); map: import("leaflet").Map; layer: import("leaflet").LayerGroup } | null>(null);
  /** Which posts are in which bubbles as they are drawn now: they are drawn again only when that changes. */
  const drawn = useRef("");
  /** The reader has moved the map themselves: it is no longer put back where it started when its size changes. */
  const touched = useRef(false);
  const start = startView(news, home);
  const [height, setHeight] = useState<string | undefined>(undefined);
  const [step, setStep] = useState(() => stepFor(start?.radiusKm ?? 0));
  /** The zoom the map came to rest at (a new one each time it does, so that the bubbles are looked at again). */
  const [view, setView] = useState<{ zoom: number } | null>(null);
  const [open, setOpen] = useState<{ news: MapNews[]; now: number } | null>(null);
  const miles = useSyncExternalStore(never, () => usesMiles(navigator.language), () => false);

  // The map fills the screen from where it starts to the foot (or, in the app, to the tabs along the bottom).
  const any = start !== null;
  useEffect(() => {
    if (!any) return;
    const fit = () => {
      if (!frame.current) return;
      const top = frame.current.getBoundingClientRect().top + window.scrollY;
      const tabs = document.querySelector<HTMLElement>('nav[aria-label="App"]');
      const below = tabs && getComputedStyle(tabs).display !== "none" ? tabs.getBoundingClientRect().height : 0;
      setHeight(`${Math.max(360, window.innerHeight - top - below)}px`);
    };
    const first = requestAnimationFrame(fit);
    window.addEventListener("resize", fit);
    // (and when something above it comes or goes, such as the line saying a report is being published)
    const page = new ResizeObserver(fit);
    page.observe(document.body);
    return () => {
      cancelAnimationFrame(first);
      window.removeEventListener("resize", fit);
      page.disconnect();
    };
  }, [any]);

  // The map itself, made once for a starting place.
  const [latitude, longitude, radius] = start ? [start.latitude, start.longitude, start.radiusKm] : [null, null, null];
  useEffect(() => {
    if (latitude === null || longitude === null || radius === null) return;
    let gone = false;
    let undo = () => {};
    void import("leaflet").then((L) => {
      const element = box.current;
      if (gone || !element) return;
      const map = L.map(element, { zoomControl: false, zoomSnap: 0, minZoom: 2, maxZoom: 18, worldCopyJump: true });
      // The corner of the map credits OpenStreetMap, whose data it is drawn from: that credit is the condition on which
      // their data may be used, so it stays. Leaflet, which only draws the map, asks for no credit on it.
      map.attributionControl.setPrefix(false);
      L.tileLayer("/map/tiles/{z}/{x}/{y}.png", { maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors' }).addTo(map);
      const layer = L.layerGroup().addTo(map);
      const across = () => Math.max(1, Math.min(map.getSize().x, map.getSize().y));
      const begin = () => map.setView([latitude, longitude], zoomFor(radius, latitude, across()), { animate: false });
      begin();
      const moved = () => {
        setStep(stepFor(radiusShown(map.getZoom(), map.getCenter().lat, across())));
        setView({ zoom: map.getZoom() });
      };
      map.on("moveend", moved);   // (the end of a zoom is one too)
      map.on("click", () => setOpen(null));
      const touch = () => {
        touched.current = true;
      };
      const touches = ["pointerdown", "wheel", "keydown"] as const;
      for (const name of touches) element.addEventListener(name, touch, { passive: true });
      // (the map is given its height a moment after the page is drawn: it is told, and until the reader has moved it
      // it is put back where it starts, so that the radius is right for the size it ends up with)
      const sized = new ResizeObserver(() => {
        map.invalidateSize({ pan: false });
        if (!touched.current) begin();
      });
      sized.observe(element);
      held.current = { L, map, layer };
      drawn.current = "";
      touched.current = false;
      moved();
      undo = () => {
        sized.disconnect();
        for (const name of touches) element.removeEventListener(name, touch);
        held.current = null;
        map.remove();
      };
    });
    return () => {
      gone = true;
      undo();
    };
  }, [latitude, longitude, radius]);

  // The bubbles, for the zoom the map is at.
  useEffect(() => {
    const now = held.current;
    if (!now || !view) return;
    const bubbles = bubblesAt(news, view.zoom);
    const which = bubbles.map((bubble) => bubble.news.map((item) => item.id).join(",")).join(" ");
    if (which === drawn.current) return;
    drawn.current = which;
    now.layer.clearLayers();
    for (const bubble of bubbles) {
      const name = bubbleName(bubble);
      const marker = now.L.marker([bubble.latitude, bubble.longitude], {
        icon: now.L.divIcon({ className: "news-bubble", html: bubbleHtml(bubble), iconSize: [BUBBLE, BUBBLE], iconAnchor: [BUBBLE / 2, BUBBLE / 2] }),
        keyboard: true,
        title: name,
        riseOnHover: true,
      });
      marker.on("click", () => {
        setOpen({ news: bubble.news, now: Date.now() });
        // (the news opens over part of the map: the bubble that was touched is kept clear of it)
        const size = now.map.getSize();
        const beside = window.matchMedia(BESIDE).matches;
        touched.current = true;
        now.map.panInside([bubble.latitude, bubble.longitude], { paddingTopLeft: [48, 72], paddingBottomRight: beside ? [384 + 48, 96] : [48, Math.round(size.y * 0.65) + 48] });
      });
      marker.addTo(now.layer);
      marker.getElement()?.setAttribute("aria-label", name);
    }
  }, [news, view]);

  // (the Escape key closes the news that is open)
  const showing = open !== null;
  useEffect(() => {
    if (!showing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showing]);

  if (!start) return null;

  const slide = (to: number) => {
    touched.current = true;
    setStep(to);
    const map = held.current?.map;
    if (map) map.setZoom(zoomFor(radiusAt(to), map.getCenter().lat, Math.max(1, Math.min(map.getSize().x, map.getSize().y))), { animate: false });
  };
  const reach = radiusLabel(radiusAt(step), miles);
  const place = open ? onePlace(open.news) : null;

  return (
    <div ref={frame} className="relative z-0 h-[70dvh] overflow-hidden rounded-xl border border-rule app:-mx-4 app:-mt-5 app:rounded-none app:border-x-0 app:border-t-0" style={height ? { height } : undefined}>
      <div ref={box} role="region" aria-label={label} className="h-full w-full" />

      {above ? <div className="pointer-events-none absolute inset-x-0 top-0 z-[1000] flex gap-2 overflow-x-auto p-3 [&>*]:pointer-events-auto [&>*]:shrink-0">{above}</div> : null}

      <div className={`pointer-events-none absolute inset-x-0 bottom-7 z-[1000] flex justify-center px-3 ${open ? "md:pr-[25rem]" : ""}`}>
        <label className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-full border border-rule bg-paper/95 px-4 py-1.5 shadow-lg backdrop-blur">
          <span className="text-sm font-semibold">Radius</span>
          <input type="range" min={0} max={SLIDER_STEPS} step={1} value={step} onChange={(event) => slide(Number(event.target.value))} aria-valuetext={reach} className="h-8 min-w-0 flex-1 accent-brand" />
          <output className="w-16 shrink-0 text-right text-sm font-semibold tabular-nums">{reach}</output>
        </label>
      </div>

      {open ? (
        <section
          aria-label="News here"
          className="rise-in absolute inset-x-0 bottom-0 z-[1100] flex max-h-[65%] flex-col rounded-t-2xl border-t border-rule bg-paper shadow-[0_-8px_30px_rgb(0_0_0/0.25)] md:inset-y-0 md:left-auto md:w-96 md:max-h-none md:rounded-none md:border-l md:border-t-0"
        >
          <div className="flex items-center justify-between gap-3 border-b border-rule py-2 pl-4 pr-2">
            <h2 className="headline min-w-0 truncate text-xl">
              {place ? (
                <Link href={`/local/${place.slug}`} className="hover:underline">
                  {place.name}
                </Link>
              ) : (
                `${plural(open.news.length, "post")} around here`
              )}
            </h2>
            <button type="button" className="button button-small button-quiet shrink-0" onClick={() => setOpen(null)} aria-label="Close">
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <FeedVideos watch={open.news.map((item) => item.id).join(" ")}>
              <ol className="space-y-5 p-4">
                {open.news.map((item) => (
                  <li key={item.id}>
                    <article>
                      {/* (the place is said once: in the heading when everything here is from it, otherwise on each) */}
                      <p className="kicker">
                        {item.kind}
                        {item.place && !place ? (
                          <>
                            {" "}
                            {item.joiner}{" "}
                            <Link href={`/local/${item.place.slug}`} className="hover:text-ink hover:underline">
                              {item.place.name}
                            </Link>
                          </>
                        ) : null}
                      </p>
                      <h3 className="headline mt-1 text-lg">
                        <Link href={`/post/${item.id}`} className="hover:underline">
                          {item.title}
                        </Link>
                      </h3>
                      {item.media?.kind === "IMAGE" ? (
                        <Link href={`/post/${item.id}`} className="mt-2 block">
                          {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded file served by this site, already sized and stripped */}
                          <img src={`/media/${item.media.id}`} alt={item.media.altText ?? ""} loading="lazy" className="max-h-72 w-full rounded-lg border border-rule object-cover" />
                        </Link>
                      ) : null}
                      {item.media?.kind === "VIDEO" ? (
                        <video data-feed-video src={`/media/${item.media.id}#t=0.1`} poster={`/media/${item.media.id}/small`} controls muted loop playsInline preload="metadata" className="mt-2 h-auto max-h-[50vh] w-full rounded-lg border border-rule bg-black" aria-label={item.media.altText ?? "Video"} />
                      ) : null}
                      <p className="mt-2 text-sm text-ink-soft">
                        {item.by} · {timeAgo(new Date(item.at), new Date(open.now))}
                      </p>
                    </article>
                  </li>
                ))}
              </ol>
            </FeedVideos>
          </div>
        </section>
      ) : null}
    </div>
  );
}
