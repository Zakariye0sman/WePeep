"use client";

// The Discover page: a map with the news on it, read the way people read the maps in the apps they know. Each bubble is
// the newest post at that spot (its picture, or its video's first moment), with how many posts are there; touching
// one opens the news from there, beside the map on a wide screen and over its foot on a phone. A slider sets how far
// the map reaches from its middle, which is how it is brought closer or taken further out (two fingers, or a mouse's
// wheel, do the same and the slider follows).
//
// Where a bubble sits is decided on the server (lib/places/map-news.ts): the centre of the post's place, unless its
// reporter shared exactly where it was. The numbers are in lib/news-map.ts. What draws the map is one of two: Google
// Maps once the site has a key for it, otherwise Leaflet over OpenStreetMap served from this site (maps/engine.ts).
// Either way the news, when it opens, takes part of the screen and the map is made smaller beside it, never covered:
// so the map's own credit (Google's logo and terms, or OpenStreetMap's) is never laid over.
import "leaflet/dist/leaflet.css";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { FeedVideos } from "@/components/feed-videos";
import type { Engine } from "@/components/maps/engine";
import { plural, timeAgo } from "@/lib/format";
import { googleMaps } from "@/lib/map-provider";
import { bubblesAt, onePlace, radiusAt, radiusLabel, radiusShown, SLIDER_STEPS, startView, stepFor, usesMiles, zoomFor, type MapNews, type Position } from "@/lib/news-map";

const never = () => () => {};

/**
 * `home`: the place of the person looking, where the map then starts. `above`: what is shown along the top of the
 * map (the page's own, drawn on the server). With no news that has a position and no home, nothing is drawn.
 */
export function NewsMap({ news, home, label, above }: { news: MapNews[]; home: Position | null; label: string; above?: React.ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const held = useRef<Engine | null>(null);
  /** Which posts are in which bubbles as they are drawn now: they are drawn again only when that changes. */
  const drawn = useRef("");
  /** The reader has moved the map themselves: it is no longer put back where it started when its size changes. */
  const touched = useRef(false);
  const start = startView(news, home);
  const [height, setHeight] = useState<string | undefined>(undefined);
  const [step, setStep] = useState(() => stepFor(start?.radiusKm ?? 0));
  /** The zoom the map came to rest at (a new one each time it does, so that the bubbles are looked at again). */
  const [view, setView] = useState<{ zoom: number } | null>(null);
  const [open, setOpen] = useState<{ news: MapNews[]; now: number; at: Position } | null>(null);
  /** The map could not be shown (Google refused the key, say). */
  const [broken, setBroken] = useState(false);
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
    const element = box.current;
    if (latitude === null || longitude === null || radius === null || !element) return;
    let gone = false;
    let undo = () => {};
    const engine = held;
    const moved = () => {
      const now = engine.current;
      if (!now) return;
      const { zoom, latitude: middle, across } = now.state();
      setStep(stepFor(radiusShown(zoom, middle, across)));
      setView({ zoom });
    };
    const opening = googleMaps ? import("@/components/maps/google").then((module) => module.openGoogleNewsMap) : import("@/components/maps/leaflet-engine").then((module) => module.openLeafletMap);
    void opening
      // (not made at all if the page has already moved on: React, while the site is being worked on, sets things up
      // twice, and two maps in one box is an error)
      .then((open) => (gone ? null : open(element, { moved, pressed: () => setOpen(null), failed: () => setBroken(true) })))
      .then((map) => {
        if (!map) return;
        if (gone) return map.destroy();
        const begin = () => map.setView({ latitude, longitude }, zoomFor(radius, latitude, map.state().across));
        const touch = () => {
          touched.current = true;
        };
        const touches = ["pointerdown", "wheel", "keydown"] as const;
        for (const name of touches) element.addEventListener(name, touch, { passive: true });
        // (the map is given its height a moment after the page is drawn, and made smaller when the news opens: it is
        // told, and until the reader has moved it it is put back where it starts, so the radius fits the size it has)
        const sized = new ResizeObserver(() => {
          map.resized();
          if (!touched.current) begin();
        });
        sized.observe(element);
        engine.current = map;
        drawn.current = "";
        touched.current = false;
        begin();
        moved();
        undo = () => {
          sized.disconnect();
          for (const name of touches) element.removeEventListener(name, touch);
          engine.current = null;
          map.destroy();
        };
      })
      .catch(() => {
        if (!gone) setBroken(true);
      });
    return () => {
      gone = true;
      undo();
    };
  }, [latitude, longitude, radius]);

  // The bubbles, for the zoom the map is at.
  useEffect(() => {
    const map = held.current;
    if (!map || !view) return;
    const bubbles = bubblesAt(news, view.zoom);
    const which = bubbles.map((bubble) => bubble.news.map((item) => item.id).join(",")).join(" ");
    if (which === drawn.current) return;
    drawn.current = which;
    map.draw(bubbles, (bubble) => {
      touched.current = true;
      setOpen({ news: bubble.news, now: Date.now(), at: { latitude: bubble.latitude, longitude: bubble.longitude } });
    });
  }, [news, view]);

  // When the news opens the map is made smaller: the bubble that was pressed is kept on what is left of it.
  const pressedAt = open?.at ?? null;
  useEffect(() => {
    if (!pressedAt) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        held.current?.resized();
        held.current?.keepInView(pressedAt);
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [pressedAt]);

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
    const map = held.current;
    if (map) {
      const { latitude: middle, across } = map.state();
      map.zoomTo(zoomFor(radiusAt(to), middle, across));
    }
  };
  const reach = radiusLabel(radiusAt(step), miles);
  const place = open ? onePlace(open.news) : null;

  return (
    <div ref={frame} data-no-pull className="relative z-0 h-[70dvh] overflow-hidden rounded-xl border border-rule app:-mx-4 app:-mt-5 app:rounded-none app:border-x-0 app:border-t-0" style={height ? { height } : undefined}>
      <div className={`absolute inset-x-0 top-0 ${open ? "bottom-[58%] md:bottom-0 md:right-96" : "bottom-0"}`}>
        <div ref={box} role="region" aria-label={label} className="h-full w-full" />

        {above ? <div className="pointer-events-none absolute inset-x-0 top-0 z-[1000] flex gap-2 overflow-x-auto p-3 [&>*]:pointer-events-auto [&>*]:shrink-0">{above}</div> : null}
        {broken ? <p role="status" className="absolute inset-x-3 top-16 z-[1000] rounded-lg border border-rule bg-paper p-3 text-sm">The map cannot be shown just now.</p> : null}

        {/* (clear of the foot of the map, where its credit is) */}
        <div className="pointer-events-none absolute inset-x-0 bottom-9 z-[1000] flex justify-center px-3">
        <label className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-full border border-rule bg-paper/95 px-4 py-1.5 shadow-lg backdrop-blur">
          <span className="text-sm font-semibold">Radius</span>
          <input type="range" min={0} max={SLIDER_STEPS} step={1} value={step} onChange={(event) => slide(Number(event.target.value))} aria-valuetext={reach} className="h-8 min-w-0 flex-1 accent-brand" />
          <output className="w-16 shrink-0 text-right text-sm font-semibold tabular-nums">{reach}</output>
        </label>
        </div>
      </div>

      {open ? (
        <section
          aria-label="News here"
          className="rise-in absolute inset-x-0 bottom-0 z-[1100] flex h-[58%] flex-col border-t border-rule bg-paper md:inset-y-0 md:left-auto md:h-auto md:w-96 md:border-l md:border-t-0"
        >
          <div className="flex items-center justify-between gap-3 border-b border-rule py-2 pl-4 pr-2">
            <h2 className="headline min-w-0 truncate text-xl">
              {place ? (
                <Link href={`/discover/${place.slug}`} className="hover:underline">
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
                            <Link href={`/discover/${item.place.slug}`} className="hover:text-ink hover:underline">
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
