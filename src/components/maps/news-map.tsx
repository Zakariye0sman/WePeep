"use client";

// The Discover page: a map with the news on it, read the way people read the maps in the apps they know. Each bubble is
// the newest post at that spot (its picture, or its video's first moment), with how many posts are there; touching
// one opens the news from there, beside the map on a wide screen and over its foot on a phone. A slider sets how far
// the map reaches from its middle, which is how it is brought closer or taken further out (two fingers, or a mouse's
// wheel, do the same and the slider follows).
//
// Where a bubble sits is decided on the server (lib/places/map-news.ts): the centre of the post's place, unless its
// reporter shared exactly where it was. The numbers are in lib/places/news-map.ts. What draws the map is one of two: Mapbox,
// in the style the owner makes in Mapbox Studio, once the site has a Mapbox token (the owner, 22 October 2026);
// otherwise Leaflet over OpenStreetMap served from this site (maps/engine.ts). (Google Maps was taken out on 5 November
// 2026, the owner: Mapbox and the free map are enough.)
//
// Under the markers, a heatmap (the owner: "use a Dynamic Heatmaps"): where posts are thick on the ground the map
// glows, a newer post counting for more (heatWeight), fading as the map is brought close. It can be switched off,
// and it follows the time chosen on the map (the last day, week, month, or all), as the markers do.
// Either way the news, when it opens, takes part of the screen and the map is made smaller beside it, never covered:
// so the map's own credit (Mapbox's logo and terms, or OpenStreetMap's) is never laid over.
//
// Replay (the owner's spec, 29 October 2026, one of "the ones that would stand out most": "Map replay slider: drag
// through time to watch an event unfold"): a slider across the time shown, the map holding only what had been posted by
// the moment it is at, and Play to run it through by itself (about fifteen seconds; still for anyone whose device asks
// for less motion, who drags it instead). An event's page opens its map in it (`replay`).

import { useT } from "@/components/shell/language";
import { useOnline } from "@/components/composer/outbox";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { FeedVideos } from "@/components/feed/feed-videos";
import type { Engine, HeatPoint, OfficialMark } from "@/components/maps/engine";
import { OfficialList } from "@/components/maps/official-list";
import { MapSearch } from "@/components/maps/map-search";
import type { OfficialReport } from "@/lib/places/official";
import { plural, timeAgo } from "@/lib/site/format";
import { mapboxMaps } from "@/lib/places/map-provider";
import { bubblesAt, heatWeight, MAP_TIMES, newsWithin, onePlace, radiusAt, radiusLabel, radiusShown, SLIDER_STEPS, startView, stepFor, usesMiles, zoomFor, type MapNews, type MapTime, type Position } from "@/lib/places/news-map";

/** From this zoom a group of posts on the map opens when tapped, instead of the map coming closer to part it. */
const GROUP_OPENS_AT = 15;

const never = () => () => {};

/** The time now, to the minute: the time chosen on the map, and how new a post is on the heat, are reckoned from it. It
 *  moves on by itself, so that a page left open, or read again in place (as the app does when it comes back to the
 *  front), is reckoned from the time it is. (0 while the page is first drawn, when nothing depends on it.) */
const MINUTE = 60_000;
const thisMinute = () => Math.floor(Date.now() / MINUTE) * MINUTE;
const everyMinute = (changed: () => void) => {
  const timer = window.setInterval(changed, MINUTE / 4);
  return () => window.clearInterval(timer);
};

/**
 * `home`: the place of the person looking, where the map then starts. `above`: what is shown along the top of the
 * map (the page's own, drawn on the server). With no news that has a position and no home, nothing is drawn.
 */
export function NewsMap({ news, home, label, above, replay = false }: { news: MapNews[]; home: Position | null; label: string; above?: React.ReactNode; replay?: boolean }) {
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
  /** The map could not be shown (Mapbox refused the token, say). */
  const [broken, setBroken] = useState(false);
  const online = useOnline();
  const t = useT();
  /** The time the map shows (MAP_TIMES), and whether the heat is on. */
  const [within, setWithin] = useState<MapTime>("all");
  const [heatOn, setHeatOn] = useState(true);
  /** What official bodies say, once "Official" has been pressed and they have answered, and the mark pressed last. */
  const [officialOn, setOfficialOn] = useState(false);
  const [official, setOfficial] = useState<OfficialReport | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const now = useSyncExternalStore(everyMinute, thisMinute, () => 0);
  /** How many maps have been made here: a map made again (the news, or the reader's place, changed) is given the heat. */
  const [made, setMade] = useState(0);
  /** Replay: the moment the map is at (null: not replaying; before the first draw, its start), and whether it runs. */
  const [replaying, setReplaying] = useState(replay);
  const [replayAt, setReplayAt] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const span = MAP_TIMES.find((one) => one.id === within)!.span;
  const replayFrom = span === Infinity ? Math.min(...news.map((item) => item.at), now) : now - span;
  const replayTo = Math.max(now, ...news.map((item) => item.at));
  const at = replayAt ?? replayTo;
  const shown = useMemo(
    () => (replaying ? news.filter((item) => item.at >= replayFrom && item.at <= at) : newsWithin(news, within, now)),
    [news, within, now, replaying, replayFrom, at],
  );
  // (running: the moment moves on, a two-hundredth of the way at a time, and stops at the end)
  useEffect(() => {
    if (!running || !replaying || now === 0) return;
    const timer = window.setInterval(() => {
      setReplayAt((was) => {
        const next = (was ?? replayFrom) + (replayTo - replayFrom) / 200;
        if (next >= replayTo) {
          setRunning(false);
          return replayTo;
        }
        return next;
      });
    }, 75);
    return () => window.clearInterval(timer);
  }, [running, replaying, now, replayFrom, replayTo]);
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
    // (Mapbox only, since 8 November 2026, the owner: with no token, or no connection, there is no map)
    if (!mapboxMaps || !online) return;
    const opening = import("@/components/maps/mapbox-engine").then((module) => module.openMapboxMap);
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
        setMade((count) => count + 1);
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
  }, [latitude, longitude, radius, online]);

  // The bubbles, for the zoom the map is at (and the time it shows).
  useEffect(() => {
    const map = held.current;
    if (!map || !view) return;
    const bubbles = bubblesAt(shown, view.zoom);
    const which = bubbles.map((bubble) => bubble.news.map((item) => item.id).join(",")).join(" ");
    if (which === drawn.current) return;
    drawn.current = which;
    map.draw(bubbles, (bubble) => {
      touched.current = true;
      // (a group of posts from more than one spot, drawn as one because they would overlap at this zoom, with how many
      // they are: a tap brings the map closer, about their middle, and they come apart, as the map apps open a group;
      // one that cannot come apart, being so close, opens)
      const spots = new Set(bubble.news.map((item) => `${item.latitude},${item.longitude}`));
      const { zoom } = map.state();
      if (spots.size > 1 && zoom < GROUP_OPENS_AT) {
        const middle = (of: (item: MapNews) => number) => bubble.news.reduce((sum, item) => sum + of(item), 0) / bubble.news.length;
        map.setView({ latitude: middle((item) => item.latitude), longitude: middle((item) => item.longitude) }, Math.min(GROUP_OPENS_AT, zoom + 2));
        return;
      }
      setOfficialOn(false);
      setOpen({ news: bubble.news, now: Date.now(), at: { latitude: bubble.latitude, longitude: bubble.longitude } });
    });
  }, [shown, view]);

  // The heat, for the posts of the time shown, on each map once it is there; none when it is switched off.
  useEffect(() => {
    const map = held.current;
    if (!map || made === 0) return;
    const points: HeatPoint[] = heatOn ? shown.map((item) => ({ latitude: item.latitude, longitude: item.longitude, weight: heatWeight(now - item.at) })) : [];
    map.heat(points);
  }, [shown, heatOn, made, now]);

  // What is official and has a spot, on each map once it is there, while its list is open.
  useEffect(() => {
    const map = held.current;
    if (!map || made === 0) return;
    const marks: OfficialMark[] = officialOn && official ? official.items.flatMap((item) => (item.latitude !== null && item.longitude !== null ? [{ id: item.id, kind: item.kind, latitude: item.latitude, longitude: item.longitude, name: item.title }] : [])) : [];
    map.official(marks, setPicked);
  }, [officialOn, official, made]);

  // (the list makes the map smaller, as a bubble's news does, and gives the room back when it closes)
  useEffect(() => {
    const waiting = requestAnimationFrame(() => held.current?.resized());
    return () => cancelAnimationFrame(waiting);
  }, [officialOn]);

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

  // (the Escape key closes the news, or the list, that is open)
  const showing = open !== null || officialOn;
  useEffect(() => {
    if (!showing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(null);
      setOfficialOn(false);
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
  const showOfficial = () => {
    setOpen(null);
    setPicked(null);
    setOfficial(null);
    setOfficialOn(true);
    void fetch("/api/official")
      .then((answer) => (answer.ok ? (answer.json() as Promise<OfficialReport>) : null))
      .catch(() => null)
      .then((report) => setOfficial(report ?? { items: [], failed: ["The official sources"] }));
  };
  const reach = radiusLabel(radiusAt(step), miles);
  const place = open ? onePlace(open.news) : null;

  return (
    <div ref={frame} data-no-pull className="relative z-0 h-[70dvh] overflow-hidden rounded-xl border border-rule app:-mx-4 app:-mt-5 app:rounded-none app:border-x-0 app:border-t-0" style={height ? { height } : undefined}>
      <div className={`absolute inset-x-0 top-0 ${showing ? "bottom-[58%] md:bottom-0 md:right-96" : "bottom-0"}`}>
        <div ref={box} role="region" aria-label={label} className="h-full w-full" />

        {above ? <div className="pointer-events-none absolute inset-x-0 top-0 z-[1000] flex gap-2 overflow-x-auto p-3 [&>*]:pointer-events-auto [&>*]:shrink-0">{above}</div> : null}
        {/* (a place searched for, the map goes there, as Snap Map's does: components/maps/map-search.tsx) */}
        <div className={`absolute inset-x-3 z-[1001] ${above ? "top-[3.75rem]" : "top-3"}`}>
          <MapSearch
            onPlace={(spot) => {
              touched.current = true;
              held.current?.setView(spot, 12);
            }}
          />
        </div>
        {!online ? <p role="status" className="absolute inset-x-3 top-16 z-[1000] rounded-2xl bg-surface bg-paper p-3 text-sm" data-map-offline>{t("The map needs a connection. The list of news still works.")}</p> : broken || !mapboxMaps ? <p role="status" className="absolute inset-x-3 top-16 z-[1000] rounded-2xl bg-surface bg-paper p-3 text-sm">{t("The map cannot be shown just now.")}</p> : null}

        {/* the time the map shows, and the heat on or off: above the radius, and not while a bubble's news is open (what
            is open is that bubble's, and on a phone the map is small then) */}
        {showing || !replaying || now === 0 ? null : (
          <div className="pointer-events-none absolute inset-x-0 bottom-[5.25rem] z-[1000] flex justify-center px-3" data-replay>
            <div className="pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-full border border-rule bg-paper/95 py-1 pl-1 pr-3 shadow-lg backdrop-blur" role="group" aria-label="Replay">
              <button
                type="button"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand"
                onClick={() => {
                  if (!running && at >= replayTo) setReplayAt(replayFrom);
                  setRunning((on) => !on);
                }}
                aria-label={running ? "Pause the replay" : "Play the replay"}
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="currentColor">{running ? <path d="M7 5h3v14H7zM14 5h3v14h-3z" /> : <path d="M8 5v14l11-7z" />}</svg>
              </button>
              <input
                type="range"
                min={replayFrom}
                max={replayTo}
                step={Math.max(1, Math.round((replayTo - replayFrom) / 200))}
                value={at}
                onChange={(event) => {
                  setRunning(false);
                  setReplayAt(Number(event.target.value));
                }}
                aria-label="When"
                aria-valuetext={new Date(at).toLocaleString()}
                className="h-8 min-w-0 flex-1 accent-brand"
              />
              <output className="w-24 shrink-0 text-right text-xs font-semibold tabular-nums" suppressHydrationWarning>
                {new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              </output>
              <button type="button" className="shrink-0 text-sm font-semibold text-ink-soft hover:text-ink" onClick={() => { setReplaying(false); setRunning(false); setReplayAt(null); }} aria-label="Stop the replay">
                Done
              </button>
            </div>
          </div>
        )}
        {showing || replaying ? null : (
          <div className="pointer-events-none absolute inset-x-0 bottom-[5.25rem] z-[1000] flex justify-center px-3">
            <div className="pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-rule bg-paper/95 p-1 shadow-lg backdrop-blur [scrollbar-width:none]" role="group" aria-label="What the map shows">
              <button type="button" onClick={() => setHeatOn((on) => !on)} aria-pressed={heatOn} className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold ${heatOn ? "bg-brand text-on-brand" : "text-ink-soft hover:text-ink"}`} title="The heatmap">
                <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5.3 1.5 1 2.5 2 3 0-3 0-6 1-8.5z" /></svg>
                Heat
              </button>
              <span className="mx-0.5 h-5 w-px shrink-0 bg-rule" aria-hidden="true" />
              {MAP_TIMES.map((one) => (
                <button key={one.id} type="button" onClick={() => setWithin(one.id)} aria-pressed={within === one.id} className={`shrink-0 rounded-full px-2 py-1 text-sm font-semibold ${within === one.id ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"}`}>
                  {one.label}
                </button>
              ))}
              <span className="mx-0.5 h-5 w-px shrink-0 bg-rule" aria-hidden="true" />
              {/* (the time chosen, from its start, the map holding only what had been posted by then) */}
              <button type="button" onClick={() => { setReplaying(true); setReplayAt(replayFrom); setRunning(!window.matchMedia("(prefers-reduced-motion: reduce)").matches); }} className="flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold text-ink-soft hover:text-ink" title="Watch it unfold">
                <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" /><path d="M12 8v4l3 2" /></svg>
                Replay
              </button>
              <span className="mx-0.5 h-5 w-px shrink-0 bg-rule" aria-hidden="true" />
              <button type="button" onClick={showOfficial} className="flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold text-ink-soft hover:text-ink" title="Warnings, closed roads and open shelters">
                <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4 3 20h18zM12 10v5M12 17.5v.1" /></svg>
                Official
              </button>
            </div>
          </div>
        )}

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
                          <img src={`/media/${item.media.id}`} alt={item.media.altText ?? ""} loading="lazy" className="max-h-72 w-full rounded-2xl bg-surface object-cover" />
                        </Link>
                      ) : null}
                      {item.media?.kind === "VIDEO" ? (
                        <video data-feed-video src={`/media/${item.media.id}#t=0.1`} poster={`/media/${item.media.id}/small`} controls muted loop playsInline preload="metadata" className="mt-2 h-auto max-h-[50vh] w-full rounded-2xl bg-surface bg-black" aria-label={item.media.altText ?? "Video"} />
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

      {officialOn ? (
        <section
          aria-label="Official"
          className="rise-in absolute inset-x-0 bottom-0 z-[1100] flex h-[58%] flex-col border-t border-rule bg-paper md:inset-y-0 md:left-auto md:h-auto md:w-96 md:border-l md:border-t-0"
        >
          <div className="flex items-center justify-between gap-3 border-b border-rule py-2 pl-4 pr-2">
            <h2 className="headline min-w-0 truncate text-xl">Official</h2>
            <button type="button" className="button button-small button-quiet shrink-0" onClick={() => setOfficialOn(false)} aria-label="Close">
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <OfficialList report={official} picked={picked} />
          </div>
        </section>
      ) : null}
    </div>
  );
}
