"use client";

// The Discover map (the owner's map spec, 8 and 12 November 2026; docs/plans/map.md), read the way people read the maps
// in the apps they know:
//   - along the top: search for a place, Filters (which kinds of thing, and "hide what nobody has checked"), and the
//     time (1 hour to All, 24 hours at first);
//   - the marks (maps/marks.ts), in layers (lib/places/map-layers.ts), by how close the map is (zoomBand), so it never
//     becomes a pile of pins: far out, a region, the heat with events and warnings; a city, groups with how many they
//     hold; a neighbourhood, each report, local issue and appeal, and the areas requests ask to have covered; a street,
//     gatherings too, and larger pictures. Grouped by the server (lib/places/map-view.ts), so it stays quick however
//     much is reported. Warnings over areas, and closed roads, are drawn as those areas and roads;
//   - the list under the map (beside it on a wide screen), of what is in view and kept in step with it: touching a mark
//     opens its news there, touching a line in the list takes the map to it; it is dragged up a step at a time. How much
//     is in view, and how much of it verified, is said as the map moves ("12 reports in view, 3 verified"), for anyone
//     who cannot see the map. With no connection, it shows what was last in view, and says when that was;
//   - the places the reader watches, their own first: opened, the map goes there and rings how far it reaches;
//   - holding a finger on the map (or the other mouse button) offers to report from there, or ask what is happening;
//   - down the right: go to where I am (the phone's position, used for that and never sent anywhere), 3D (buildings
//     and the lie of the land; not with less data or less motion: flat is the start, to spare the battery), and north
//     (once it has been turned).
// An event's page opens it in event mode: its reports alone, numbered in the order they came, inside its outline, with
// the timeline to drag through (`event`). Replay does the same for any time on Discover.
//
// The list takes part of the screen and the map is made smaller above it (or beside it), never covered: so Mapbox's
// logo and credit are never laid over. Where a post sits is decided on the server, and only ever from the position it
// may be shown at (lib/places/shown-spot.ts). With no connection there is no map (the owner): the list still works.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { nearestPlaceAction } from "@/app/actions";
import { useOnline } from "@/components/composer/outbox";
import { FeedVideos } from "@/components/feed/feed-videos";
import { useLowData } from "@/components/feed/low-data";
import type { Engine, HeatPoint, OfficialShape } from "@/components/maps/engine";
import { MapSearch } from "@/components/maps/map-search";
import { eventMark, officialMark, postMark, storyMark, type Drawn } from "@/components/maps/marks";
import { OfficialList } from "@/components/maps/official-list";
import { SensitiveCover } from "@/components/posts/sensitive-cover";
import { watchedHere } from "@/components/posts/watched";
import { useT } from "@/components/shell/language";
import { circleRing, coneOf, marksAt, type MapMark } from "@/lib/places/map-clusters";
import { ALL_LAYERS, BAND_FROM, CITY_REACH, DEFAULT_TIME, inViewWords, isMapTime, MAP_LAYERS, MAP_TIMES, zoomBand, type MapLabel, type MapLayer, type MapPost, type MapStory, type MapTime, type ZoomBand } from "@/lib/places/map-layers";
import type { EventMark, MapView } from "@/lib/places/map-view";
import { mapboxMaps } from "@/lib/places/map-provider";
import { zoomFor, type Position } from "@/lib/places/news-map";
import type { OfficialReport } from "@/lib/places/official";
import { timeAgo } from "@/lib/site/format";

/** From this zoom a group of posts opens when touched, instead of the map coming closer to part it. */
const GROUP_OPENS_AT = 15;
/** The zoom the map goes to for one spot (a line in the list, the reader's own position). */
const STREET = 15;
/** The reader's choices on the map, kept on this device alone (lib/site: other keys keep their first name). */
const CHOICES_KEY = "wepeop.map";
const CHOICES_CHANGED = "wepeop-map-choices";
/** (where a browser keeps nothing, for this visit only) */
let unkept: string | null = null;
const readChoices = (): string | null => {
  try {
    return localStorage.getItem(CHOICES_KEY) ?? unkept;
  } catch {
    return unkept;
  }
};
const watchChoices = (changed: () => void) => {
  window.addEventListener(CHOICES_CHANGED, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(CHOICES_CHANGED, changed);
    window.removeEventListener("storage", changed);
  };
};
type Choices = { time: MapTime; off: MapLayer[]; hideUnverified: boolean };
const FIRST_CHOICES: Choices = { time: DEFAULT_TIME, off: [], hideUnverified: false };
function parseChoices(raw: string | null): Choices {
  try {
    const kept = JSON.parse(raw ?? "null") as { time?: unknown; off?: unknown; hideUnverified?: unknown } | null;
    if (!kept) return FIRST_CHOICES;
    return {
      time: isMapTime(kept.time) ? kept.time : DEFAULT_TIME,
      off: Array.isArray(kept.off) ? ALL_LAYERS.filter((layer) => (kept.off as unknown[]).includes(layer)) : [],
      hideUnverified: kept.hideUnverified === true,
    };
  } catch {
    return FIRST_CHOICES;
  }
}
function keepChoices(choices: Choices) {
  unkept = JSON.stringify(choices);
  try {
    localStorage.setItem(CHOICES_KEY, unkept);
  } catch {
    // (kept for this visit only)
  }
  window.dispatchEvent(new Event(CHOICES_CHANGED));
}

/** What was last in view, kept on this device for when there is no connection (the owner's map spec: "offline, the last
 *  viewed area stays readable"): the list under the map, and when it was read. */
const LAST_KEY = "wepeep.map.last";
type Last = { at: number; list: MapPost[]; total: number; verified: number };
const readLast = (): string | null => {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
};
const watchLast = (changed: () => void) => {
  window.addEventListener("storage", changed);
  window.addEventListener("offline", changed);
  return () => {
    window.removeEventListener("storage", changed);
    window.removeEventListener("offline", changed);
  };
};
function parseLast(raw: string | null): Last | null {
  try {
    const kept = JSON.parse(raw ?? "null") as Partial<Last> | null;
    if (!kept || typeof kept.at !== "number" || !Array.isArray(kept.list)) return null;
    return { at: kept.at, list: kept.list, total: Number(kept.total) || kept.list.length, verified: Number(kept.verified) || 0 };
  } catch {
    return null;
  }
}
function keepLast(view: MapView) {
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify({ at: Date.now(), list: view.list, total: view.total, verified: view.verified }));
  } catch {
    // (nothing kept: offline, the list is empty)
  }
}

/** The area a request asks to have covered, about where it is shown: a block's worth when that is its own spot, more
 *  when it is widened or is its place's middle. */
const REQUEST_NEAR_M = 300;
const REQUEST_AREA_M = 800;

const MINUTE = 60_000;
const thisMinute = () => Math.floor(Date.now() / MINUTE) * MINUTE;
const everyMinute = (changed: () => void) => {
  const timer = window.setInterval(changed, MINUTE / 4);
  return () => window.clearInterval(timer);
};
const watchMotion = (changed: () => void) => {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
const lessMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A place the reader watches (`own`: their own place); one with no spot on the map yet is a link to its page. */
type Watched = { slug: string; name: string; latitude: number | null; longitude: number | null; own?: boolean };
type Placed = Watched & Position;
const placed = (place: Watched): place is Placed => place.latitude !== null && place.longitude !== null;
type Sheet = "peek" | "half" | "full";
/** What is open in the list: a mark's news, an event, newsroom stories about a place, or what official bodies say. */
type Opened = { what: "news"; key: string; news: MapPost[]; count: number; at: Position } | { what: "event"; event: EventMark } | { what: "stories"; place: { slug: string; name: string }; stories: MapStory[]; at: Position } | { what: "official" } | null;

const LABEL_CLASS: Record<MapLabel, string> = { VERIFIED: "label-verified", UNVERIFIED: "label-unverified", DISPUTED: "label-disputed", FALSE: "label-false", OPINION: "label-opinion" };
const LABEL_WORD: Record<MapLabel, string> = { VERIFIED: "Verified", UNVERIFIED: "Unverified", DISPUTED: "Disputed", FALSE: "False", OPINION: "Opinion" };

const ICON = "h-5 w-5";
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/**
 * `start`: where the map opens (lib/places/news-map.ts, startView); with none, nothing is drawn. `above`: what is shown
 * along the very top (the page's own). `event`: an event's map. `watched`: the places the reader watches, their own
 * first, and `reachKm`, how far around them their alerts reach (5 km unless they chose: Settings). `unplaced`: places
 * with no spot on the map yet, still a touch away. `missing`: a place asked for that could not be found. `signedIn`:
 * whether the reader may report and ask (in the app).
 */
export function NewsMap({ label, start, above, event = null, watched = [], reachKm = 5, unplaced = [], missing = null, signedIn = false }: { label: string; start: (Position & { radiusKm: number }) | null; above?: React.ReactNode; event?: { id: string; title: string } | null; watched?: Watched[]; reachKm?: number; unplaced?: { slug: string; name: string }[]; missing?: string | null; signedIn?: boolean }) {
  const t = useT();
  const frame = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const held = useRef<Engine | null>(null);
  /** The reader has moved the map themselves: it is no longer put back where it started when its size changes. */
  const touched = useRef(false);
  /** (read by the map's own events, made once) */
  const signedInNow = useRef(signedIn);
  /** Less data, as the map is made (it then starts flat). */
  const lowDataNow = useRef(false);
  useEffect(() => {
    signedInNow.current = signedIn;
  }, [signedIn]);
  const [height, setHeight] = useState<string | undefined>(undefined);
  /** How many maps have been made here, and how many times the map has come to rest (each asks for what is in view). */
  const [made, setMade] = useState(0);
  const [rest, setRest] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null);
  const [broken, setBroken] = useState(false);
  const online = useOnline();
  const lowData = useLowData();
  const reduced = useSyncExternalStore(watchMotion, lessMotion, () => false);
  useEffect(() => {
    lowDataNow.current = lowData;
  }, [lowData]);
  const now = useSyncExternalStore(everyMinute, thisMinute, () => 0);

  // ---- what the reader chose (kept on this device: CHOICES_KEY; an event's map shows all its time)
  const raw = useSyncExternalStore(watchChoices, readChoices, () => null);
  const choices = useMemo(() => parseChoices(raw), [raw]);
  const time: MapTime = event ? "all" : choices.time;
  const layers: ReadonlySet<MapLayer> = useMemo(() => new Set(ALL_LAYERS.filter((layer) => !choices.off.includes(layer))), [choices]);
  const hideUnverified = choices.hideUnverified;
  const setTime = (next: MapTime) => keepChoices({ ...choices, time: next });
  const setHideUnverified = (next: boolean) => keepChoices({ ...choices, hideUnverified: next });

  // ---- what is shown
  const [view, setView] = useState<MapView | null>(null);
  const [asking, setAsking] = useState(false);
  const [unread, setUnread] = useState(false);
  const [opened, setOpened] = useState<Opened>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet>("peek");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filters = useRef<HTMLDialogElement>(null);
  const [official, setOfficial] = useState<OfficialReport | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [deep, setDeep] = useState(false);
  const [turned, setTurned] = useState(false);
  const [press, setPress] = useState<{ x: number; y: number; latitude: number; longitude: number; place: string | null | undefined } | null>(null);
  const [notice, setNotice] = useState<string | null>(missing ? t("{place} is not on the map yet. This is the map around you.", { place: missing }) : null);
  /** A place the reader watches, opened: its reach is ringed on the map. */
  const [focus, setFocus] = useState<Placed | null>(null);
  /** The requests drawn (read by the map's own events, which are made once). */
  const requestsNow = useRef<MapPost[]>([]);
  /** The list pulled by its handle: where the finger went down, and whether it moved enough to be a pull. */
  const pullFrom = useRef<number | null>(null);
  const pulled = useRef(false);
  /** What was last in view on this device (LAST_KEY), for when there is no connection. */
  const lastRaw = useSyncExternalStore(watchLast, readLast, () => null);
  const last = useMemo(() => parseLast(lastRaw), [lastRaw]);
  const [locating, setLocating] = useState(false);
  /** Replay (and an event's map): every post of the time, grouped here as the moment moves; the moment; whether it runs. */
  const [replaying, setReplaying] = useState(Boolean(event));
  const [everything, setEverything] = useState<MapPost[] | null>(null);
  const [replayAt, setReplayAt] = useState<number | null>(null);
  const [running, setRunning] = useState(false);

  const replayFrom = useMemo(() => (everything?.length ? Math.min(...everything.map((one) => one.at)) : now), [everything, now]);
  const replayTo = useMemo(() => Math.max(now, ...(everything ?? []).map((one) => one.at)), [everything, now]);
  const at = replayAt ?? replayTo;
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

  // The map fills the screen from where it starts to the foot (or, in the app, to the tabs along the bottom).
  const any = start !== null;
  useEffect(() => {
    if (!any) return;
    const fit = () => {
      if (!frame.current) return;
      const top = frame.current.getBoundingClientRect().top + window.scrollY;
      const tabs = document.querySelector<HTMLElement>('nav[aria-label="App"]');
      const below = tabs && getComputedStyle(tabs).display !== "none" ? tabs.getBoundingClientRect().height : 0;
      setHeight(`${Math.max(420, window.innerHeight - top - below)}px`);
    };
    const first = requestAnimationFrame(fit);
    window.addEventListener("resize", fit);
    const page = new ResizeObserver(fit);
    page.observe(document.body);
    return () => {
      cancelAnimationFrame(first);
      window.removeEventListener("resize", fit);
      page.disconnect();
    };
  }, [any]);

  // ---- the map itself, made once for a starting place
  const [latitude, longitude, radius] = start ? [start.latitude, start.longitude, start.radiusKm] : [null, null, null];
  useEffect(() => {
    const element = box.current;
    if (latitude === null || longitude === null || radius === null || !element) return;
    // (Mapbox only, since 8 November 2026, the owner: with no token, or no connection, there is no map)
    if (!mapboxMaps || !online) return;
    let gone = false;
    let undo = () => {};
    const engine = held;
    void import("@/components/maps/mapbox-engine")
      .then((module) =>
        gone
          ? null
          : module.openMapboxMap(element, {
              moved: () => {
                setRest((count) => count + 1);
                setZoom(engine.current?.state().zoom ?? null);
                setPress(null);
              },
              pressed: () => {
                setPress(null);
                setOpened(null);
                setChosen(null);
                setFocus(null);
              },
              // (something official drawn as an area or a road, or a request's area: opened in the list, as a mark is)
              shape: (set, id) => {
                setPress(null);
                if (set === "official") {
                  setChosen(`official:${id}`);
                  setPicked(id);
                  setOpened({ what: "official" });
                } else {
                  const post = requestsNow.current.find((one) => one.id === id);
                  if (!post) return;
                  setChosen(`request:${id}`);
                  setOpened({ what: "news", key: `request:${id}`, news: [post], count: 1, at: { latitude: post.latitude, longitude: post.longitude } });
                }
                setSheet((was) => (was === "peek" ? "half" : was));
              },
              // (someone not signed in cannot report or ask: nothing is looked up for them)
              held: (spot) => setPress({ ...spot, place: signedInNow.current ? undefined : null }),
              turned: setTurned,
              failed: () => setBroken(true),
            }),
      )
      .then((map) => {
        if (!map) return;
        if (gone) return map.destroy();
        const begin = () => map.setView({ latitude, longitude }, zoomFor(radius, latitude, map.state().across));
        const touch = () => {
          touched.current = true;
        };
        const touches = ["pointerdown", "wheel", "keydown"] as const;
        for (const name of touches) element.addEventListener(name, touch, { passive: true });
        // (the map is given its height a moment after the page is drawn, and made smaller when the list grows: it is
        // told, and until the reader has moved it it is put back where it starts, so the place fits the size it has)
        const sized = new ResizeObserver(() => {
          map.resized();
          if (!touched.current) begin();
        });
        sized.observe(element);
        engine.current = map;
        touched.current = false;
        begin();
        // (in three dimensions at first: the owner, 13 November 2026, "3D by default"; flat with less data or less motion)
        if (!lowDataNow.current && !lessMotion()) {
          map.depth(true);
          setDeep(true);
        }
        setMade((count) => count + 1);
        setZoom(map.state().zoom);
        setRest((count) => count + 1);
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

  // ---- what is in view, asked for each time the map comes to rest (or the choices change)
  const wanted = [...layers].sort().join(",");
  useEffect(() => {
    const map = held.current;
    if (!map || made === 0) return;
    const state = map.state();
    const z = String(Math.round(state.zoom * 10) / 10);
    const round = (value: number) => String(Math.round(value * 1000) / 1000);
    const query = event
      ? new URLSearchParams({ event: event.id, z, all: "1", ...(hideUnverified ? { unverified: "hide" } : {}) })
      : new URLSearchParams({ w: round(state.box.west), s: round(state.box.south), e: round(state.box.east), n: round(state.box.north), z, time, layers: wanted, ...(hideUnverified ? { unverified: "hide" } : {}), ...(replaying ? { all: "1" } : {}) });
    const control = new AbortController();
    const waiting = window.setTimeout(() => {
      setAsking(true);
      fetch(`/api/map?${query}`, { signal: control.signal })
        .then((answer) => (answer.ok ? (answer.json() as Promise<MapView>) : null))
        .then((got) => {
          setAsking(false);
          setUnread(!got);
          if (!got) return;
          setView(got);
          if (!event) keepLast(got);
          if (got.posts) setEverything(event && hideUnverified ? got.posts.filter((one) => one.label !== "UNVERIFIED") : got.posts);
        })
        .catch((error: unknown) => {
          if ((error as Error).name === "AbortError") return;
          setAsking(false);
          setUnread(true);
        });
    }, 180);
    return () => {
      window.clearTimeout(waiting);
      control.abort();
    };
    // (an event's map is grouped here, from its posts, as the map moves: it is asked for once)
  }, [made, event, time, wanted, hideUnverified, replaying, event ? 0 : rest]); // eslint-disable-line react-hooks/exhaustive-deps

  // What official bodies say, while their layer is on (fetched again after five minutes).
  const warningsOn = layers.has("warnings");
  useEffect(() => {
    if (!warningsOn || !online) return;
    let live = true;
    const ask = () =>
      fetch("/api/official")
        .then((answer) => (answer.ok ? (answer.json() as Promise<OfficialReport>) : null))
        .catch(() => null)
        .then((report) => {
          if (live) setOfficial(report ?? { items: [], failed: [t("The official sources")] });
        });
    void ask();
    const timer = window.setInterval(ask, 5 * MINUTE);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [warningsOn, online, t]);

  // ---- the marks
  const order = useMemo(() => new Map((view?.order ?? []).map((id, index) => [id, index + 1])), [view]);
  // (what the zoom shows: lib/places/map-layers.ts. A replay, and an event's map, are grouped here, as the map moves)
  const band: ZoomBand = (replaying || event) && zoom !== null ? zoomBand(zoom) : view?.band ?? "neighbourhood";
  const marks: MapMark[] = useMemo(() => {
    if ((replaying || event) && everything && zoom !== null) {
      const until = replaying ? at : Infinity;
      const shown = everything.filter((one) => one.at <= until && layers.has(one.layer));
      // (an event's map: every report of it, numbered, whatever the zoom)
      if (event) return marksAt(shown, zoom);
      const here = zoomBand(zoom);
      if (here === "region") return [];
      return marksAt(shown.filter((one) => one.layer !== "requests" && (one.layer !== "gatherings" || here === "street")), zoom, here === "city" ? CITY_REACH : undefined);
    }
    return view?.marks ?? [];
  }, [replaying, event, everything, zoom, at, layers, view]);
  // (the requests in view, drawn as the areas they ask to have covered: from a neighbourhood's zoom)
  const requested: MapPost[] = useMemo(() => {
    if (event || !layers.has("requests")) return [];
    if (replaying && everything && zoom !== null) {
      const here = zoomBand(zoom);
      return here === "neighbourhood" || here === "street" ? everything.filter((one) => one.layer === "requests" && one.at <= at) : [];
    }
    return view?.requests ?? [];
  }, [event, layers, replaying, everything, zoom, at, view]);
  useEffect(() => {
    requestsNow.current = requested;
  }, [requested]);

  const nameOf = useCallback(
    (mark: MapMark) => {
      const [first] = mark.news;
      const one = `${t(first.kind)}${first.place ? ` ${t(first.joiner)} ${first.place.name}` : ""}${first.fixed ? ` (${t("fixed")})` : ""}: ${first.title}`;
      return mark.count === 1 ? one : t("{count} posts. On top: {post}", { count: mark.count, post: one });
    },
    [t],
  );

  const pressMark = useCallback(
    (mark: MapMark, key: string) => {
      const map = held.current;
      if (!map) return;
      touched.current = true;
      setPress(null);
      // (a group from more than one spot, drawn as one because they would overlap at this zoom: a touch brings the
      // map closer about their middle, and they come apart, as the map apps open a group; one that cannot, opens.
      // At a city's zoom, where a group is only how many it holds, a touch always brings the map to the neighbourhood)
      const state = map.state();
      const middle = (of: (item: MapPost) => number) => mark.news.reduce((sum, item) => sum + of(item), 0) / mark.news.length;
      const centre = () => ({ latitude: middle((item) => item.latitude), longitude: middle((item) => item.longitude) });
      if (!event && zoomBand(state.zoom) === "city") {
        map.flyTo(centre(), Math.max(BAND_FROM.neighbourhood + 0.5, state.zoom + 2));
        return;
      }
      if (mark.spread && state.zoom < GROUP_OPENS_AT) {
        map.flyTo(centre(), Math.min(GROUP_OPENS_AT, state.zoom + 2));
        return;
      }
      setChosen(key);
      setOpened({ what: "news", key, news: mark.news, count: mark.count, at: { latitude: mark.latitude, longitude: mark.longitude } });
      setSheet((was) => (was === "peek" ? "half" : was));
    },
    [event],
  );

  useEffect(() => {
    const map = held.current;
    if (!map || made === 0) return;
    const drawn: Drawn[] = [];
    for (const mark of marks) {
      const key = `post:${mark.news.map((one) => one.id).join(",")}`;
      const look = postMark(mark, { now: Date.now(), seen: watchedHere(mark.news[0].id), chosen: chosen === key, number: event ? order.get(mark.news[0].id) ?? null : null, compact: !event && band === "city", light: lowData, street: band === "street" });
      drawn.push({ ...look, name: nameOf(mark), onPress: () => pressMark(mark, key) });
    }
    if (!event && layers.has("events")) {
      for (const one of view?.events ?? []) {
        const key = `event:${one.id}`;
        const name = one.developing ? t("Event, developing: {title}, {count} reports", { title: one.title, count: one.reports }) : t("Event: {title}, {count} reports", { title: one.title, count: one.reports });
        drawn.push({ ...eventMark(one, chosen === key, { reports: t(one.reports === 1 ? "report" : "reports") }, band === "region"), name, onPress: () => {
          setPress(null);
          setChosen(key);
          setOpened({ what: "event", event: one });
          setSheet((was) => (was === "peek" ? "half" : was));
        } });
      }
    }
    // (newsroom stories, one mark for each place they name)
    if (!event && layers.has("news")) {
      const byPlace = new Map<string, MapStory[]>();
      for (const story of view?.stories ?? []) byPlace.set(story.place.slug, [...(byPlace.get(story.place.slug) ?? []), story]);
      for (const [slug, stories] of byPlace) {
        const [first] = stories;
        const key = `news:${slug}`;
        const name = stories.length === 1 ? t("Newsroom story about {place}: {title}", { place: first.place.name, title: first.title }) : t("{count} newsroom stories about {place}", { count: stories.length, place: first.place.name });
        drawn.push({ ...storyMark({ slug, latitude: first.latitude, longitude: first.longitude, count: stories.length }, chosen === key), name, onPress: () => {
          setPress(null);
          setChosen(key);
          setOpened({ what: "stories", place: first.place, stories, at: { latitude: first.latitude, longitude: first.longitude } });
          setSheet((was) => (was === "peek" ? "half" : was));
        } });
      }
    }
    if (warningsOn && official) {
      for (const item of official.items) {
        if (item.latitude === null || item.longitude === null) continue;
        const key = `official:${item.id}`;
        drawn.push({ ...officialMark({ id: item.id, kind: item.kind, serious: item.serious, latitude: item.latitude, longitude: item.longitude }, chosen === key), name: item.title, onPress: () => {
          setPress(null);
          setChosen(key);
          setPicked(item.id);
          setOpened({ what: "official" });
          setSheet((was) => (was === "peek" ? "half" : was));
        } });
      }
    }
    map.draw(drawn);
  }, [made, marks, chosen, event, order, layers, view, band, lowData, warningsOn, official, nameOf, pressMark, t]);

  // What official bodies say covers an area or a road: drawn as that area or road (and its mark, above).
  useEffect(() => {
    if (made === 0) return;
    const shapes: OfficialShape[] = warningsOn && official
      ? official.items.flatMap((item) => (item.shape ? [{ id: item.id, type: item.shape.type, points: item.shape.points, tone: item.serious ? ("serious" as const) : item.kind === "closure" ? ("closed" as const) : ("notice" as const) }] : []))
      : [];
    held.current?.official(shapes);
  }, [made, warningsOn, official]);

  // The areas requests ask to have covered.
  useEffect(() => {
    if (made === 0) return;
    held.current?.requests(requested.map((one) => ({ id: one.id, ring: circleRing(one, one.exact ? REQUEST_NEAR_M : REQUEST_AREA_M) })));
  }, [made, requested]);

  // On an event's map, which way each report was filmed, where WePeep's camera recorded its compass (to the moment, in a replay).
  useEffect(() => {
    if (made === 0) return;
    const filmed = event && everything ? everything.filter((one) => typeof one.heading === "number" && (!replaying || one.at <= at) && layers.has(one.layer)) : [];
    held.current?.cones(filmed.map((one) => coneOf(one, one.heading as number)));
  }, [made, event, everything, replaying, at, layers]);

  // A watched place opened: how far around it the reader's alerts reach, ringed.
  useEffect(() => {
    if (made === 0) return;
    held.current?.reach(focus && layers.has("watched") ? circleRing(focus, reachKm * 1000) : null);
  }, [made, focus, layers, reachKm]);

  // The heat, for what is in view (or, in a replay, what had been posted by its moment); none when it is switched off.
  useEffect(() => {
    const map = held.current;
    if (!map || made === 0) return;
    let points: HeatPoint[] = [];
    if (layers.has("heat")) {
      points = (replaying || event) && everything
        ? everything.filter((one) => one.at <= (replaying ? at : Infinity) && layers.has(one.layer)).map((one) => ({ latitude: one.latitude, longitude: one.longitude, weight: 1 }))
        : (view?.heat ?? []).map(([latitude, longitude, weight]) => ({ latitude, longitude, weight }));
    }
    map.heat(points);
  }, [made, layers, replaying, event, everything, at, view]);

  // An event's outline.
  useEffect(() => {
    if (made === 0) return;
    held.current?.outline(event ? view?.outline ?? null : null);
  }, [made, event, view]);

  // When the list grows, the map is made smaller: what was touched is kept on what is left of it.
  const keep = useMemo(() => (opened?.what === "news" || opened?.what === "stories" ? opened.at : opened?.what === "event" ? { latitude: opened.event.latitude, longitude: opened.event.longitude } : null), [opened]);
  useEffect(() => {
    if (!keep) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        held.current?.resized();
        held.current?.keepInView(keep);
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [keep, sheet]);

  // (Escape closes what is open: the menu of a spot held, then the news, then the list back to its start)
  useEffect(() => {
    const onKey = (key: KeyboardEvent) => {
      if (key.key !== "Escape" || filtersOpen) return;
      if (press) return setPress(null);
      if (opened) {
        setOpened(null);
        setChosen(null);
        return;
      }
      setSheet("peek");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press, opened, filtersOpen]);

  // A spot held: which town or neighbourhood it is in (rounded to about a kilometre before it is asked: lib/places/geocode.ts).
  const pressAt = press ? `${press.latitude},${press.longitude}` : "";
  useEffect(() => {
    if (!press || press.place !== undefined) return;
    let live = true;
    void nearestPlaceAction(press.latitude, press.longitude).then((found) => {
      if (live) setPress((was) => (was && `${was.latitude},${was.longitude}` === pressAt ? { ...was, place: found.name ?? null } : was));
    });
    return () => {
      live = false;
    };
  }, [pressAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // The filter window.
  useEffect(() => {
    const dialog = filters.current;
    if (!dialog) return;
    if (filtersOpen && !dialog.open) dialog.showModal();
    if (!filtersOpen && dialog.open) dialog.close();
  }, [filtersOpen]);

  if (!start) return null;

  // (with no connection, what was last in view on this device)
  const offline = !view && !online && !event ? last : null;
  const total = view?.total ?? offline?.total ?? 0;
  const verified = view?.verified ?? offline?.verified ?? 0;
  const said = inViewWords(total, verified);
  const off = ALL_LAYERS.filter((layer) => !layers.has(layer) && (layer !== "watched" || watched.length > 0)).length + (hideUnverified ? 1 : 0);
  const listed = event ? [...(everything ?? [])].filter((one) => !replaying || one.at <= at).sort((one, other) => one.at - other.at) : view?.list ?? offline?.list ?? [];
  const toggle = (layer: MapLayer) => keepChoices({ ...choices, off: layers.has(layer) ? [...choices.off, layer] : choices.off.filter((one) => one !== layer) });
  const goTo = (post: MapPost) => {
    touched.current = true;
    const map = held.current;
    if (!map) return;
    map.flyTo({ latitude: post.latitude, longitude: post.longitude }, Math.max(map.state().zoom, STREET));
    const mark = marks.find((one) => one.news.some((item) => item.id === post.id));
    if (mark) setChosen(`post:${mark.news.map((one) => one.id).join(",")}`);
  };
  const locate = () => {
    if (!("geolocation" in navigator)) return setNotice(t("This device cannot say where it is."));
    setLocating(true);
    // (the phone's position: the map goes there, and it is used for nothing else. It is never sent anywhere or kept)
    navigator.geolocation.getCurrentPosition(
      (spot) => {
        setLocating(false);
        touched.current = true;
        held.current?.flyTo({ latitude: spot.coords.latitude, longitude: spot.coords.longitude }, STREET);
      },
      () => {
        setLocating(false);
        setNotice(t("Location is off for this site. Turn it on in your browser's settings to go to where you are."));
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: MINUTE },
    );
  };
  const openPlace = (place: Placed) => {
    if (focus?.slug === place.slug) return setFocus(null);
    touched.current = true;
    setFocus(place);
    const map = held.current;
    if (map) map.flyTo(place, zoomFor(reachKm * 1.15, place.latitude, map.state().across));
  };
  const bigger: Record<Sheet, Sheet> = { peek: "half", half: "full", full: "full" };
  const smaller: Record<Sheet, Sheet> = { peek: "peek", half: "peek", full: "half" };
  const startReplay = () => {
    setOpened(null);
    setChosen(null);
    setEverything(null);
    setReplayAt(null);
    setReplaying(true);
    setRunning(!reduced);
  };
  const stopReplay = () => {
    setReplaying(false);
    setRunning(false);
    setReplayAt(null);
    setEverything(null);
  };
  const place = opened?.what === "news" && opened.news.every((one) => one.place?.slug === opened.news[0].place?.slug) ? opened.news[0].place : null;
  const nextSheet: Record<Sheet, Sheet> = { peek: "half", half: "full", full: "peek" };
  const sheetWords: Record<Sheet, string> = { peek: t("Show the list"), half: t("Show more of the list"), full: t("Show less") };
  const mapBottom = { peek: "bottom-[5.5rem]", half: "bottom-1/2", full: "bottom-[82%]" }[sheet];
  const sheetHeight = { peek: "h-[5.5rem]", half: "h-1/2", full: "h-[82%]" }[sheet];

  return (
    // (what is happening, with warnings and breaking news on it: no Peeper here, lib/peeper.ts)
    <div ref={frame} data-no-pull data-serious className="relative z-0 h-[70dvh] overflow-hidden rounded-2xl border border-rule app:-mx-4 app:-mt-6 app:rounded-none app:border-x-0 app:border-t-0" style={height ? { height } : undefined}>
      <div className={`absolute inset-x-0 top-0 ${mapBottom} md:bottom-0 md:right-96`} data-map-area>
        {/* (data-chosen: one is picked, and the rest are quieter: globals.css) */}
        <div ref={box} role="region" aria-label={label} className="h-full w-full" data-chosen={chosen ? "" : undefined} />

        {/* along the top: the page's own, then search and Filters, then the time */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-[1000] flex flex-col gap-2 p-3 [&>*]:pointer-events-auto">
          {above ? <div className="flex gap-2 overflow-x-auto [&>*]:shrink-0">{above}</div> : null}
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              {/* (a place searched for, the map goes there: components/maps/map-search.tsx) */}
              <MapSearch
                onPlace={(spot) => {
                  touched.current = true;
                  held.current?.flyTo(spot, 12);
                }}
              />
            </div>
            <button type="button" className="button button-small shrink-0 bg-paper shadow-md" onClick={() => setFiltersOpen(true)} aria-haspopup="dialog" data-map-filters>
              <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" {...stroke}><path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4" /></svg>
              {off ? t("Filters ({count} off)", { count: off }) : t("Filters")}
            </button>
          </div>
          {event ? null : (
            <div className="flex max-w-full items-center gap-1 self-start overflow-x-auto rounded-full border border-rule bg-paper p-1 shadow-md [scrollbar-width:none]" role="group" aria-label={t("The time the map shows")}>
              {MAP_TIMES.map((one) => (
                <button key={one.id} type="button" onClick={() => setTime(one.id)} aria-pressed={time === one.id} className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${time === one.id ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"}`}>
                  {t(one.label)}
                </button>
              ))}
              <span className="mx-1 h-5 w-px shrink-0 bg-rule" aria-hidden="true" />
              <button type="button" onClick={replaying ? stopReplay : startReplay} aria-pressed={replaying} className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold ${replaying ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"}`}>
                <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" {...stroke}><path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" /><path d="M12 8v4l3 2" /></svg>
                {t("Replay")}
              </button>
            </div>
          )}
        </div>

        {/* down the right: where I am, 3D, north */}
        <div className="absolute right-3 top-1/2 z-[1000] flex -translate-y-1/2 flex-col gap-2" data-map-controls>
          <button type="button" className="flex h-11 w-11 items-center justify-center rounded-full border border-rule bg-paper text-ink shadow-md" onClick={locate} aria-label={t("Go to where I am")} title={t("Go to where I am")} aria-busy={locating}>
            <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" {...stroke}><circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="1.5" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
          </button>
          {lowData || reduced ? null : (
            <button type="button" className={`flex h-11 w-11 items-center justify-center rounded-full border border-rule text-sm font-bold shadow-md ${deep ? "bg-ink text-paper" : "bg-paper text-ink"}`} onClick={() => {
              const next = !deep;
              setDeep(next);
              held.current?.depth(next);
            }} aria-pressed={deep} aria-label={deep ? t("Show the map flat") : t("Show buildings and the land in 3D")} title={deep ? t("Show the map flat") : t("Show buildings and the land in 3D")}>
              {deep ? "2D" : "3D"}
            </button>
          )}
          {turned ? (
            <button type="button" className="flex h-11 w-11 items-center justify-center rounded-full border border-rule bg-paper text-ink shadow-md" onClick={() => held.current?.north()} aria-label={t("Turn the map back to north")} title={t("Turn the map back to north")}>
              <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" {...stroke}><path d="M12 3l4 9h-8zM12 12v9" /></svg>
            </button>
          ) : null}
        </div>

        {/* what is wrong, if anything */}
        {!online ? (
          <p role="status" className="absolute inset-x-3 top-1/3 z-[1000] rounded-2xl border border-rule bg-paper p-3 text-sm shadow-md" data-map-offline>{t("The map needs a connection. The list of news still works.")}</p>
        ) : broken || !mapboxMaps ? (
          <p role="status" className="absolute inset-x-3 top-1/3 z-[1000] rounded-2xl border border-rule bg-paper p-3 text-sm shadow-md">{t("The map cannot be shown just now.")}</p>
        ) : notice ? (
          <p role="status" className="absolute inset-x-3 top-1/3 z-[1000] flex items-start justify-between gap-3 rounded-2xl border border-rule bg-paper p-3 text-sm shadow-md">
            {notice}
            <button type="button" className="button button-small button-quiet shrink-0" onClick={() => setNotice(null)}>{t("Close")}</button>
          </p>
        ) : null}

        {/* a spot held: report from there, or ask what is happening (in the app) */}
        {press ? (
          <div role="dialog" aria-label={t("Here")} className="absolute z-[1050] w-64 rounded-2xl border border-rule bg-paper p-3 shadow-lg" style={{ left: `clamp(12px, ${press.x - 128}px, calc(100% - 268px))`, top: `clamp(12px, ${press.y + 12}px, calc(100% - 240px))` }} data-map-held>
            <p className="dateline text-xs text-ink-soft">{press.place ? press.place : press.place === undefined ? t("Finding where this is…") : t("Here")}</p>
            <div className="mt-2 flex flex-col gap-2">
              <Link href={`/new?type=REPORT${press.place ? `&place=${encodeURIComponent(press.place)}` : ""}`} className="button button-small button-primary justify-center" data-acts>{t("Report from here")}</Link>
              <Link href={`/requests${press.place ? `?place=${encodeURIComponent(press.place)}` : ""}#ask`} className="button button-small justify-center" data-acts>{t("Ask what's happening here")}</Link>
              <p className="text-sm text-ink-soft app:hidden">{t("In the app you can report from here, or ask what is happening.")}</p>
              <button type="button" className="button button-small button-quiet justify-center" onClick={() => setPress(null)}>{t("Close")}</button>
            </div>
          </div>
        ) : null}

        {/* replay, and an event's timeline: drag through the time to watch it unfold */}
        {replaying && now !== 0 ? (
          // (clear of the foot of the map, where Mapbox's logo and credit are)
          <div className="pointer-events-none absolute inset-x-0 bottom-9 z-[1000] flex justify-center px-3" data-replay>
            <div className="pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-full border border-rule bg-paper py-1 pl-1 pr-3 shadow-lg" role="group" aria-label={t("Replay")}>
              <button type="button" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand" onClick={() => {
                if (!running && at >= replayTo) setReplayAt(replayFrom);
                setRunning((on) => !on);
              }} aria-label={running ? t("Pause the replay") : t("Play the replay")}>
                <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="currentColor">{running ? <path d="M7 5h3v14H7zM14 5h3v14h-3z" /> : <path d="M8 5v14l11-7z" />}</svg>
              </button>
              <input type="range" min={replayFrom} max={replayTo} step={Math.max(1, Math.round((replayTo - replayFrom) / 200))} value={at} onChange={(change) => {
                setRunning(false);
                setReplayAt(Number(change.target.value));
              }} aria-label={t("When")} aria-valuetext={new Date(at).toLocaleString()} className="h-8 min-w-0 flex-1 accent-brand" />
              <output className="dateline w-24 shrink-0 text-right text-xs" suppressHydrationWarning>{new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</output>
              {event ? null : <button type="button" className="button button-small button-quiet shrink-0" onClick={stopReplay}>{t("Done")}</button>}
            </div>
          </div>
        ) : null}
      </div>

      {/* the list: under the map on a phone (a sheet, pulled up a step at a time), beside it on a wide screen */}
      <section aria-label={t("What is on the map")} className={`absolute inset-x-0 bottom-0 z-[1100] flex flex-col border-t border-rule bg-paper ${sheetHeight} md:inset-y-0 md:left-auto md:right-0 md:h-auto md:w-96 md:border-l md:border-t-0`} data-map-sheet={sheet}>
        <div className="flex items-center justify-between gap-2 border-b border-rule px-4 py-2">
          {/* (pressed, the list grows a step and then goes back; pulled up or down, a step that way) */}
          <button
            type="button"
            className="flex min-w-0 flex-1 touch-none flex-col items-start text-left md:pointer-events-none"
            onPointerDown={(down) => {
              pullFrom.current = down.clientY;
              pulled.current = false;
            }}
            onPointerUp={(up) => {
              if (pullFrom.current === null) return;
              const by = up.clientY - pullFrom.current;
              pullFrom.current = null;
              if (Math.abs(by) < 24) return;
              pulled.current = true;
              setSheet((was) => (by < 0 ? bigger[was] : smaller[was]));
            }}
            onPointerCancel={() => {
              pullFrom.current = null;
            }}
            onClick={() => {
              if (pulled.current) {
                pulled.current = false;
                return;
              }
              setSheet(nextSheet[sheet]);
            }}
            aria-expanded={sheet !== "peek"}
            aria-label={sheetWords[sheet]}
            data-map-handle
          >
            <span className="mx-auto mb-1 h-1 w-10 rounded-full bg-rule-strong md:hidden" aria-hidden="true" />
            <span className="truncate font-semibold" aria-live="polite" data-map-summary>
              {view || offline ? t(said.phrase, said.values) : asking ? t("Reading the map…") : unread ? t("The map could not be read just now. Move it to try again.") : t("Reading the map…")}
            </span>
            {view?.more ? <span className="text-xs text-ink-soft">{t("Only the newest are shown: choose a shorter time to see them all.")}</span> : null}
            {offline ? (
              <span className="dateline text-xs text-ink-soft" suppressHydrationWarning>
                {t("Offline. What was in view at {time}", { time: new Date(offline.at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) })}
              </span>
            ) : null}
          </button>
          {opened ? (
            <button type="button" className="button button-small button-quiet shrink-0" onClick={() => { setOpened(null); setChosen(null); }}>{t("Back to the list")}</button>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {opened?.what === "news" ? (
            <section aria-label={t("News here")} className="p-4">
              <h2 className="headline text-xl">
                {place ? <Link href={`/discover/${place.slug}`} className="hover:underline">{place.name}</Link> : t("{count} posts around here", { count: opened.count })}
              </h2>
              <FeedVideos watch={opened.news.map((item) => item.id).join(" ")}>
                <ol className="mt-3 space-y-6">
                  {opened.news.map((item) => (
                    <li key={item.id}>
                      <article>
                        <p className="kicker flex flex-wrap items-center gap-2">
                          <span className={`badge ${LABEL_CLASS[item.label]}`}>{t(LABEL_WORD[item.label])}</span>
                          {t(item.kind)}
                          {item.place && !place ? <> {t(item.joiner)} <Link href={`/discover/${item.place.slug}`} className="hover:text-ink hover:underline">{item.place.name}</Link></> : null}
                        </p>
                        <h3 className="headline mt-1 text-lg"><Link href={`/post/${item.id}`} className="hover:underline">{item.title}</Link></h3>
                        {/* (an upsetting picture or video covered, tap to view: components/posts/sensitive-cover.tsx) */}
                        {item.media ? (
                          <SensitiveCover sensitive={item.sensitive} className="mt-2">
                            {item.media.kind === "IMAGE" ? (
                              <Link href={`/post/${item.id}`} className="mt-2 block">
                                {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded file served by this site, already sized and stripped */}
                                <img src={`/media/${item.media.id}`} alt={item.media.altText ?? ""} loading="lazy" className="max-h-72 w-full rounded-2xl bg-surface object-cover" />
                              </Link>
                            ) : (
                              <video data-feed-video src={`/media/${item.media.id}#t=0.1`} poster={`/media/${item.media.id}/small`} controls muted loop playsInline preload="metadata" className="mt-2 h-auto max-h-[50vh] w-full rounded-2xl bg-black" aria-label={item.media.altText ?? t("Video")} />
                            )}
                          </SensitiveCover>
                        ) : null}
                        <p className="dateline mt-2 text-xs text-ink-soft" suppressHydrationWarning>{item.by} · {timeAgo(new Date(item.at), new Date(now))}</p>
                      </article>
                    </li>
                  ))}
                </ol>
              </FeedVideos>
              {opened.count > opened.news.length && place ? (
                <p className="mt-4 text-sm"><Link href={`/discover/${place.slug}`} className="link">{t("{count} more on {place}'s page", { count: opened.count - opened.news.length, place: place.name })}</Link></p>
              ) : null}
            </section>
          ) : opened?.what === "event" ? (
            <section aria-label={t("Event")} className="p-4">
              <p className="kicker">{t("Event")}</p>
              <h2 className="headline mt-1 text-xl"><Link href={`/events/${opened.event.id}`} className="hover:underline">{opened.event.title}</Link></h2>
              <p className="dateline mt-1 text-xs text-ink-soft">{t(opened.event.reports === 1 ? "1 report" : "{count} reports", { count: opened.event.reports })}</p>
              <Link href={`/events/${opened.event.id}`} className="button button-small mt-3">{t("Open the event")}</Link>
            </section>
          ) : opened?.what === "stories" ? (
            <section aria-label={t("Newsroom stories")} className="p-4">
              <h2 className="headline text-xl">{t("Newsroom stories about {place}", { place: opened.place.name })}</h2>
              <ol className="mt-3 divide-y divide-rule">
                {opened.stories.map((story) => (
                  <li key={story.id} className="py-3">
                    <p className="kicker">{story.source || t("A newsroom")}</p>
                    <h3 className="mt-1 font-semibold leading-snug"><Link href={`/news/${story.id}`} className="hover:underline">{story.title}</Link></h3>
                    <p className="dateline mt-1 text-xs text-ink-soft" suppressHydrationWarning>{timeAgo(new Date(story.at), new Date(now))}</p>
                  </li>
                ))}
              </ol>
            </section>
          ) : opened?.what === "official" ? (
            <section aria-label={t("Official")}>
              <OfficialList report={official} picked={picked} />
            </section>
          ) : (
            <>
            {/* (what official bodies say, at the top of the list while the layer is on: warnings come first, and
                some have no spot on the map at all) */}
            {warningsOn ? (
              <button type="button" className="flex w-full items-center gap-3 border-b border-rule px-4 py-3 text-left hover:bg-surface" onClick={() => { setPicked(null); setOpened({ what: "official" }); setSheet((was) => (was === "peek" ? "half" : was)); }} data-map-official>
                <svg viewBox="0 0 24 24" className={`${ICON} shrink-0 text-[var(--breaking)]`} aria-hidden="true" {...stroke}><path d="M12 4 3 20h18zM12 10v5M12 17.5v.1" /></svg>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{t("Official warnings, closed roads and open shelters")}</span>
                  <span className="dateline text-xs text-ink-soft">{official ? t(official.items.length === 1 ? "1 now" : "{count} now", { count: official.items.length }) : t("Reading…")}</span>
                </span>
              </button>
            ) : null}
            {/* (the places the reader watches, their own first: opened, the map goes there and rings their reach) */}
            {!event && watched.length && layers.has("watched") ? (
              <div className="flex gap-2 overflow-x-auto border-b border-rule px-4 py-3 [scrollbar-width:none]" role="group" aria-label={t("Places you watch")} data-map-watched>
                {watched.map((place) => {
                  const words = place.own ? t("Your place: {place}", { place: place.name }) : place.name;
                  return placed(place) ? (
                    <button key={place.slug} type="button" className="button button-small shrink-0" aria-pressed={focus?.slug === place.slug} onClick={() => openPlace(place)}>{words}</button>
                  ) : (
                    <Link key={place.slug} href={`/discover/${place.slug}`} className="button button-small shrink-0">{words}</Link>
                  );
                })}
              </div>
            ) : null}
            {focus ? (
              <p className="flex flex-wrap items-baseline gap-x-2 border-b border-rule px-4 py-2 text-sm" data-map-focus>
                <Link href={`/discover/${focus.slug}`} className="link">{t("{place}'s page", { place: focus.name })}</Link>
                <span className="dateline text-xs text-ink-soft">{t("Ringed: {count} km around it", { count: reachKm })}</span>
              </p>
            ) : null}
            {listed.length ? (
            <ol className="divide-y divide-rule" data-map-list>
              {listed.map((item) => (
                <li key={item.id} className="flex items-start gap-3 px-4 py-3">
                  {event ? <span className="dateline mt-1 w-6 shrink-0 text-right text-xs font-bold">{order.get(item.id) ?? ""}</span> : null}
                  <div className="min-w-0 flex-1">
                    <p className="kicker flex flex-wrap items-center gap-2">
                      <span className={`badge ${LABEL_CLASS[item.label]}`}>{t(LABEL_WORD[item.label])}</span>
                      {t(item.kind)}{item.place ? <> {t(item.joiner)} {item.place.name}</> : null}
                    </p>
                    <h3 className="mt-1 font-semibold leading-snug"><Link href={`/post/${item.id}`} className="hover:underline">{item.title}</Link></h3>
                    <p className="dateline mt-1 text-xs text-ink-soft" suppressHydrationWarning>{item.by} · {timeAgo(new Date(item.at), new Date(now))}</p>
                  </div>
                  <button type="button" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink" onClick={() => goTo(item)} aria-label={t("Show {title} on the map", { title: item.title })}>
                    <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" {...stroke}><path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z" /><circle cx="12" cy="10" r="2" /></svg>
                  </button>
                </li>
              ))}
            </ol>
          ) : view ? (
            <p className="p-4 text-sm text-ink-soft">{event ? t("Nothing of this event is on the map yet.") : t("Nothing reported here in this time. Choose a longer time, or move the map.")}</p>
          ) : !online && !event ? (
            <p className="p-4 text-sm text-ink-soft">{t("No connection, and nothing kept from before on this device. The list comes back with the connection.")}</p>
          ) : null}
            {/* (places with no spot on the map yet: still a touch away) */}
            {!event && unplaced.length ? (
              <p className="border-t border-rule px-4 py-3 text-sm text-ink-soft" data-map-unplaced>
                {t("Not on the map yet:")}{" "}
                {unplaced.map((place, index) => (
                  <span key={place.slug}>
                    {index ? ", " : ""}
                    <Link href={`/discover/${place.slug}`} className="link">{place.name}</Link>
                  </span>
                ))}
              </p>
            ) : null}
            </>
          )}
        </div>
      </section>

      {/* Filters: which kinds of thing the map shows, and whether to leave out what nobody has checked */}
      <dialog ref={filters} aria-labelledby="map-filters-title" className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-2xl border border-rule bg-paper p-0 text-ink shadow-lg backdrop:bg-black/40" onClose={() => setFiltersOpen(false)} onClick={(click) => click.target === filters.current && setFiltersOpen(false)}>
        <div className="p-4">
          <h2 id="map-filters-title" className="headline text-xl">{t("What the map shows")}</h2>
          <fieldset className="mt-3">
            <legend className="label">{t("Kinds")}</legend>
            <ul className="divide-y divide-rule">
              {MAP_LAYERS.filter((layer) => layer.id !== "watched" || watched.length > 0).map((layer) => (
                <li key={layer.id}>
                  <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-2">
                    <span>{t(layer.label)}</span>
                    <input type="checkbox" className="h-5 w-5 shrink-0 accent-[var(--brand)]" checked={layers.has(layer.id)} onChange={() => toggle(layer.id)} />
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          <label className="mt-3 flex min-h-11 cursor-pointer items-center justify-between gap-3 border-t border-rule pt-3">
            <span>{t("Hide what nobody has checked yet")}</span>
            <input type="checkbox" className="h-5 w-5 shrink-0 accent-[var(--brand)]" checked={hideUnverified} onChange={() => setHideUnverified(!hideUnverified)} />
          </label>
          <div className="mt-4 flex justify-end gap-2">
            {off ? <button type="button" className="button button-small button-quiet" onClick={() => keepChoices({ ...choices, off: [], hideUnverified: false })}>{t("Show everything")}</button> : null}
            <button type="button" className="button button-small button-primary" onClick={() => setFiltersOpen(false)}>{t("Done")}</button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
