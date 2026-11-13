// The map drawn with Mapbox (the owner, 22 October 2026: "For the custom map use Mapbox Studio, and use a Dynamic
// Heatmaps and use Custom Location Markers"; the only map since 8 November 2026). Its look is the style the owner makes in
// Mapbox Studio (NEXT_PUBLIC_MAPBOX_STYLE), or Mapbox's own streets until there is one. It draws the Discover page's
// map (openMapboxMap) and a place's small one (components/maps/places-map.tsx).
//
// - The marks are this site's own (maps/marks.ts), drawn over the map; each is kept as long as it is drawn the same, so
//   that moving the map does not draw every picture again. Their order (warnings over events over reports...) is the
//   order of the layers (lib/places/map-layers.ts).
// - The heatmap is Mapbox's own layer, in the colours and reach set in maps/heat.ts, under the marks.
// - What official bodies say covers an area is that area, outlined and lightly hatched; a closed road is a grey line along
//   it; the area a request asks to have covered is a dashed circle; a watched place's reach is a thin green ring; an
//   event's outline (event mode) a dashed shape. All under the marks and under the map's own place names, in the
//   colours of the page's theme (globals.css): red only for what is serious.
// - Light or dark, as the page is (the owner's map spec: "base map light/dark"), and it follows the page when that
//   changes: what is drawn on it is drawn again on the new style.
// - The world beyond the United States is darkened (the owner, 13 November 2026: "we are launching in America first"),
//   over the map's own colours and names, fading out as the map comes to a city (lib/places/united-states.ts).
// - It can be turned and tilted (two fingers, or the right mouse button), and put back with "north"; in three dimensions
//   (the owner's spec: "3D buildings and terrain at street zoom") it shows buildings from street level and the lie of
//   the land. A long press, or the other mouse button, is told to the page (to report or ask about that spot).
// Mapbox's logo and credit stay in their corner, as its terms ask. Its performance figures are not sent (what it sends
// and keeps in a reader's browser all the same is in the Privacy and Cookie policies). (Mapbox counts zoom on tiles twice
// the size of the others', so its zoom is one less for the same view.)
import "mapbox-gl/dist/mapbox-gl.css";

import type { Drawn } from "@/components/maps/marks";
import { CLEAR, nudgeFor, type HeatPoint, type OfficialShape, type OpenEngine, type RequestArea } from "@/components/maps/engine";
import { HEAT_COLOURS, HEAT_FULL_UNTIL, HEAT_GONE_AT, HEAT_OPACITY, HEAT_REACH, ONE_POST } from "@/components/maps/heat";
import { MAPBOX_STYLE, MAPBOX_STYLE_DARK, MAPBOX_TOKEN } from "@/lib/places/map-provider";
import { UNITED_STATES } from "@/lib/places/united-states";
import type { Position } from "@/lib/places/news-map";

/** Mapbox's zoom for the same view as the others' (its tiles are twice as large). */
export const ITS_ZOOM = -1;
/** How long the style may take to come before the map is given up (a style that never comes is never retried). */
const STYLE_MS = 30_000;
/** Mapbox's heatmap adds up the posts at a spot, each its weight times the intensity times its shader's Gaussian at the
 *  centre (GAUSS). The intensity is set so that three new posts at one spot are amber, and many red. */
const GAUSS = 0.3989422804014327;
const INTENSITY = (1 - (1 - ONE_POST) ** 3) / 3 / GAUSS;
/** A finger held this long, without moving more than HOLD_SLACK pixels, is a long press. */
const HOLD_MS = 550;
const HOLD_SLACK = 10;
/** In three dimensions: how far the map tilts, and from what zoom the buildings stand (street level). */
const TILT = 55;
const BUILDINGS_FROM = 14;
/** The site's green, for what Mapbox draws (its paint takes colours, not the page's tokens). */
const GREEN = "#08753a";
/** How much taller than wide a pin is: its point, under its disc (globals.css, .mark-pin). */
export const PIN_POINT = 10;
/** The map's own words (place and road names) in the site's own font (the owner's map spec: "Figtree place names"),
 *  drawn by the browser from the font the page has loaded (Mapbox's localFontFamily) in place of the style's fonts. */
export const MAP_FONT = "Figtree";

/** A colour of the page's theme (globals.css), for what Mapbox paints; this one where there is no page (a test). */
const token = (name: string, fallback: string) => {
  if (typeof document === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
};
/** Whether the page is in its dark look (chosen, or the phone's own: globals.css), by how dark its paper is. */
export function darkLook(): boolean {
  const paper = parseInt(token("--paper", "#ffffff").slice(1), 16);
  return 0.2126 * ((paper >> 16) & 255) + 0.7152 * ((paper >> 8) & 255) + 0.0722 * (paper & 255) < 128;
}
const styleFor = (dark: boolean) => (dark ? MAPBOX_STYLE_DARK : MAPBOX_STYLE);

/** A light diagonal hatching in a colour, for an official area (the owner's map spec: "outlined area with light
 *  hatching"), as an image Mapbox can repeat: 16 pixels square, drawn at twice the screen's density. */
export function hatch(colour: string): { width: number; height: number; data: Uint8Array } {
  const size = 16;
  const value = parseInt(colour.slice(1), 16);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const at = (y * size + x) * 4;
      data[at] = (value >> 16) & 255;
      data[at + 1] = (value >> 8) & 255;
      data[at + 2] = value & 255;
      data[at + 3] = (x + y) % size < 3 ? 120 : 0;
    }
  }
  return { width: size, height: size, data };
}

/** Something of the site's own drawn on the map at a spot, for a place's small map (components/maps/places-map.tsx). */
export type HtmlMarker = Position & { html: string; className: string; size: number; name: string; onPress?: () => void };

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A Mapbox map in the owner's style, in this box, once it is up. `cooperative`: for a map inside a page that scrolls
 * (two fingers, or Ctrl and the wheel, move it). `flat`: never turned or tilted (a place's small map). The opening fails
 * if the map cannot be had; a token refused after that tells `failed`. `mark` puts markers on it, in place of the ones
 * before.
 */
export async function openMapbox(element: HTMLElement, options: { center: Position; zoom: number; cooperative?: boolean; flat?: boolean; failed?: () => void }) {
  const mapboxgl = (await import("mapbox-gl")).default;
  // (the font first: the map draws its words with it from the start; a font that does not come in two seconds is not waited for)
  if (typeof document !== "undefined" && document.fonts) await Promise.race([document.fonts.load(`500 16px "${MAP_FONT}"`), new Promise((done) => setTimeout(done, 2000))]).catch(() => undefined);
  mapboxgl.accessToken = MAPBOX_TOKEN ?? "";
  const flat = options.flat ?? true;
  const map = new mapboxgl.Map({
    container: element,
    style: styleFor(darkLook()),
    localFontFamily: MAP_FONT,
    projection: "mercator",
    center: [options.center.longitude, options.center.latitude],
    zoom: options.zoom + ITS_ZOOM,
    attributionControl: true,
    performanceMetricsCollection: false,
    cooperativeGestures: options.cooperative ?? false,
    dragRotate: !flat,
    pitchWithRotate: !flat,
    touchPitch: !flat,
    maxPitch: TILT + 5,
  });
  if (flat) {
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
  }

  // What goes wrong. Until the style has come, anything: it could not be had (a token or an address Mapbox refuses, a
  // style that is not there, no connection, Mapbox down), and the map would wait for it for ever; so would a style that
  // has not come in STYLE_MS. Once the map is up, a token Mapbox refuses: by a request's answer (401, or 403 from an
  // address the token is not limited to), or in words with no answer to go by (its own check of the token, which
  // leaves the map blank). Anything else (a tile that did not come, say) is only written down, as Mapbox does when
  // nobody listens.
  let opening: ((error: Error) => void) | null = null;
  let styled = false;
  let failed = false;
  map.once("style.load", () => {
    styled = true;
  });
  map.on("error", ({ error }) => {
    const status = (error as Error & { status?: number }).status;
    if (opening && !styled) return opening(error);
    if (status === 401 || status === 403 || /access token/i.test(error.message)) {
      if (opening) return opening(error);
      if (failed) return;
      failed = true;
      options.failed?.();
      return;
    }
    console.error(error);
  });
  const late = setTimeout(() => {
    if (!styled) opening?.(new Error("Mapbox's style did not come"));
  }, STYLE_MS);
  try {
    await new Promise<void>((ready, refused) => {
      opening = refused;
      map.once("load", () => ready());
    });
  } catch (error) {
    map.remove();
    throw error;
  } finally {
    clearTimeout(late);
    opening = null;
  }

  /** The face of a marker: its HTML, look, size and name, and what pressing it does (kept up to date: `press`). */
  const faceOf = (marker: HtmlMarker & { order?: number; strength?: number; anchor?: "center" | "bottom" }, press: { current?: () => void }) => {
    const face = document.createElement("div");
    face.className = marker.className;
    face.innerHTML = marker.html;
    face.style.width = `${marker.size}px`;
    // (a pin is taller than it is wide: its point is under its disc, where it is)
    face.style.height = `${marker.size + (marker.anchor === "bottom" ? PIN_POINT : 0)}px`;
    if (marker.strength !== undefined && marker.strength < 1) face.style.opacity = String(marker.strength);
    if (marker.name) {
      face.title = marker.name;
      face.setAttribute("aria-label", marker.name);
    }
    face.setAttribute("role", marker.onPress ? "button" : "img");
    if (marker.onPress) {
      face.tabIndex = 0;
      // (a press on a marker is not a press on the map)
      face.addEventListener("click", (event) => {
        event.stopPropagation();
        press.current?.();
      });
      face.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        press.current?.();
      });
    }
    return face;
  };

  /** A set of markers, each replaced whole when the set is drawn again (a place's small map). */
  const markSet = () => {
    let marks: { remove(): void }[] = [];
    return (markers: readonly HtmlMarker[]) => {
      for (const one of marks) one.remove();
      marks = markers.map((marker) => new mapboxgl.Marker({ element: faceOf(marker, { current: marker.onPress }), anchor: "center" }).setLngLat([marker.longitude, marker.latitude]).addTo(map));
    };
  };
  const mark = markSet();

  /** The Discover map's marks: kept while each is drawn the same (by its key and look), so nothing is drawn twice. */
  const keyed = () => {
    const shown = new Map<string, { marker: { remove(): void }; look: string; press: { current?: () => void } }>();
    return (marks: readonly Drawn[]) => {
      const wanted = new Set<string>();
      for (const one of marks) {
        wanted.add(one.key);
        const look = `${one.html}|${one.className}|${one.size}|${one.order}|${one.strength ?? 1}|${one.anchor ?? "center"}|${one.name}|${one.latitude},${one.longitude}`;
        const had = shown.get(one.key);
        if (had && had.look === look) {
          had.press.current = one.onPress;
          continue;
        }
        had?.marker.remove();
        const press = { current: one.onPress };
        const face = faceOf(one, press);
        const marker = new mapboxgl.Marker({ element: face, anchor: one.anchor ?? "center" }).setLngLat([one.longitude, one.latitude]).addTo(map);
        marker.getElement().style.zIndex = String(one.order);
        shown.set(one.key, { marker, look, press });
      }
      for (const [key, had] of shown) {
        if (wanted.has(key)) continue;
        had.marker.remove();
        shown.delete(key);
      }
    };
  };

  return {
    mapboxgl,
    map,
    mark,
    markSet,
    keyed,
    destroy() {
      mark([]);
      map.remove();
    },
  };
}

const pointsOf = (points: readonly HeatPoint[]) => ({
  type: "FeatureCollection" as const,
  features: points.map((point) => ({ type: "Feature" as const, properties: { weight: point.weight }, geometry: { type: "Point" as const, coordinates: [point.longitude, point.latitude] } })),
});

const shapeOf = (ring: readonly [number, number][] | null) => ({
  type: "FeatureCollection" as const,
  features: ring ? [{ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [ring.map(([longitude, latitude]) => [longitude, latitude])] } }] : [],
});

const officialOf = (shapes: readonly OfficialShape[]) => ({
  type: "FeatureCollection" as const,
  features: shapes.map((shape) => ({
    type: "Feature" as const,
    properties: { id: shape.id, tone: shape.tone },
    geometry: shape.type === "area" ? { type: "Polygon" as const, coordinates: [[...shape.points, shape.points[0]]] } : { type: "LineString" as const, coordinates: shape.points },
  })),
});

const conesOf = (rings: readonly [number, number][][]) => ({
  type: "FeatureCollection" as const,
  features: rings.map((ring) => ({ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [ring] } })),
});

const requestsOf = (areas: readonly RequestArea[]) => ({
  type: "FeatureCollection" as const,
  features: areas.map((area) => ({ type: "Feature" as const, properties: { id: area.id }, geometry: { type: "Polygon" as const, coordinates: [area.ring] } })),
});

/** The world, with the United States cut out of it: what is darkened. */
const BEYOND = {
  type: "FeatureCollection" as const,
  features: [{ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], ...UNITED_STATES] } }],
};
/** How dark the world beyond is, by the site's zoom: as far out as a region, then fading to nothing by a city's. */
export const BEYOND_SHADE: [number, number][] = [[4, 0.6], [7, 0.5], [9, 0]];

/** What can be pressed among the shapes drawn (the rest is the map itself). */
const PRESSABLE = ["official-fill-serious", "official-fill-notice", "official-fill-closed", "official-edge", "official-closed", "requests-fill"];

/** The Discover page's map, on Mapbox (what the page needs of it: maps/engine.ts). */
export const openMapboxMap: OpenEngine = async (element, events) => {
  const opened = await openMapbox(element, { center: { latitude: 20, longitude: 0 }, zoom: 2, flat: false, failed: () => events.failed() });
  const { map } = opened;
  const draw = opened.keyed();

  // What is drawn on the map (as Mapbox's own shapes, under the marks), kept so that it can be drawn again on a new style.
  const data: Record<"official" | "requests" | "reach" | "outline" | "cones" | "heat", unknown> = {
    official: officialOf([]),
    requests: requestsOf([]),
    reach: shapeOf(null),
    outline: shapeOf(null),
    cones: conesOf([]),
    heat: pointsOf([]),
  };
  const set = (source: keyof typeof data, value: unknown) => {
    data[source] = value;
    (map.getSource(source) as { setData(data: unknown): void } | undefined)?.setData(value);
  };
  const dress = () => {
    const red = token("--breaking", "#c81e1e");
    const amber = token("--notice", "#b45309");
    const grey = token("--closed", "#57534e");
    const ink = token("--ink-soft", "#5c635f");
    for (const [name, colour] of [["hatch-serious", red], ["hatch-notice", amber]] as const) {
      if (!map.hasImage?.(name)) map.addImage(name, hatch(colour), { pixelRatio: 2 });
    }
    for (const [source, value] of Object.entries(data)) map.addSource(source, { type: "geojson", data: value as never });
    // (all under the map's own place names, so those stay readable: the first layer of words in the style)
    const words = map.getStyle()?.layers?.find((layer) => layer.type === "symbol" && Boolean((layer.layout as Record<string, unknown> | undefined)?.["text-field"]))?.id;
    const add = (layer: Record<string, unknown>) => map.addLayer(layer as never, words);
    const areas = ["==", ["geometry-type"], "Polygon"];
    const roads = ["==", ["geometry-type"], "LineString"];
    // what official bodies say covers an area: hatched, and outlined; a closure grey, and its road a grey dashed line
    add({ id: "official-fill-serious", type: "fill", source: "official", filter: ["all", areas, ["==", ["get", "tone"], "serious"]], paint: { "fill-pattern": "hatch-serious" } });
    add({ id: "official-fill-notice", type: "fill", source: "official", filter: ["all", areas, ["==", ["get", "tone"], "notice"]], paint: { "fill-pattern": "hatch-notice" } });
    add({ id: "official-fill-closed", type: "fill", source: "official", filter: ["all", areas, ["==", ["get", "tone"], "closed"]], paint: { "fill-color": grey, "fill-opacity": 0.06 } });
    add({ id: "official-edge", type: "line", source: "official", filter: ["any", areas, ["!=", ["get", "tone"], "closed"]], layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": ["match", ["get", "tone"], "serious", red, "notice", amber, grey], "line-width": ["case", roads, 4, 2] } });
    add({ id: "official-closed", type: "line", source: "official", filter: ["all", roads, ["==", ["get", "tone"], "closed"]], layout: { "line-join": "round" }, paint: { "line-color": grey, "line-width": 4, "line-dasharray": [1.5, 1] } });
    // the area a request asks to have covered: a dashed circle, barely filled
    add({ id: "requests-fill", type: "fill", source: "requests", paint: { "fill-color": ink, "fill-opacity": 0.05 } });
    add({ id: "requests-edge", type: "line", source: "requests", paint: { "line-color": ink, "line-width": 1.5, "line-dasharray": [2, 2] } });
    // a watched place's reach: a thin ring in the site's green
    add({ id: "reach-edge", type: "line", source: "reach", paint: { "line-color": GREEN, "line-width": 1.5 } });
    // an event's outline: a light fill and a dashed edge
    add({ id: "outline-fill", type: "fill", source: "outline", paint: { "fill-color": ink, "fill-opacity": 0.06 } });
    add({ id: "outline-edge", type: "line", source: "outline", paint: { "line-color": ink, "line-width": 2, "line-dasharray": [2, 1.5] } });
    // which way each report of an event was filmed: a light cone from where it is shown
    add({ id: "cones-fill", type: "fill", source: "cones", paint: { "fill-color": ink, "fill-opacity": 0.14 } });
    add({ id: "cones-edge", type: "line", source: "cones", paint: { "line-color": ink, "line-width": 1, "line-opacity": 0.6 } });
    // the world beyond the United States, darkened: over the map's own colours and names (no layer below it), under the
    // marks, which are not layers
    if (!map.getSource("beyond")) map.addSource("beyond", { type: "geojson", data: BEYOND as never });
    map.addLayer({
      id: "beyond",
      type: "fill",
      source: "beyond",
      paint: { "fill-color": "#0b0d0c", "fill-opacity": ["interpolate", ["linear"], ["zoom"], ...BEYOND_SHADE.flatMap(([zoom, shade]) => [zoom + ITS_ZOOM, shade])] },
    } as never);
    // the heat, over the shapes
    const colours: unknown[] = ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(8, 117, 58, 0)"];
    for (const [at, colour] of HEAT_COLOURS) colours.push(at, colour);
    add({
      id: "heat",
      type: "heatmap",
      source: "heat",
      maxzoom: HEAT_GONE_AT + ITS_ZOOM,
      paint: {
        "heatmap-weight": ["get", "weight"],
        "heatmap-intensity": INTENSITY,
        "heatmap-color": colours,
        "heatmap-radius": HEAT_REACH,
        "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], HEAT_FULL_UNTIL + ITS_ZOOM, HEAT_OPACITY, HEAT_GONE_AT + ITS_ZOOM, 0],
      },
    });
  };
  dress();

  // three dimensions: the lie of the land (Mapbox's elevation), and the buildings of the style's own streets, where it has them
  let deep = false;
  const depth = (on: boolean) => {
    deep = on;
    if (on) {
      if (!map.getSource("elevation")) map.addSource("elevation", { type: "raster-dem", url: "mapbox://mapbox.mapbox-terrain-dem-v1", tileSize: 512, maxzoom: 14 });
      map.setTerrain({ source: "elevation", exaggeration: 1.2 });
      const streets = map.getStyle()?.sources?.composite;
      if (streets && !map.getLayer("buildings")) {
        const firstWords = map.getStyle()?.layers?.find((layer) => layer.type === "symbol" && Boolean((layer.layout as Record<string, unknown> | undefined)?.["text-field"]))?.id;
        map.addLayer(
          {
            id: "buildings",
            source: "composite",
            "source-layer": "building",
            filter: ["==", "extrude", "true"],
            type: "fill-extrusion",
            minzoom: BUILDINGS_FROM + ITS_ZOOM,
            paint: {
              "fill-extrusion-color": "#d9dcda",
              "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], BUILDINGS_FROM + ITS_ZOOM, 0, BUILDINGS_FROM + ITS_ZOOM + 0.5, ["get", "height"]],
              "fill-extrusion-base": ["interpolate", ["linear"], ["zoom"], BUILDINGS_FROM + ITS_ZOOM, 0, BUILDINGS_FROM + ITS_ZOOM + 0.5, ["get", "min_height"]],
              "fill-extrusion-opacity": 0.75,
            },
          },
          firstWords,
        );
      }
    } else {
      map.setTerrain(null);
      if (map.getLayer("buildings")) map.removeLayer("buildings");
    }
    const tilt = { pitch: on ? TILT : 0, duration: reducedMotion() ? 0 : 600 };
    map.easeTo(tilt);
  };

  // a long press (a finger held still), or the other mouse button: told to the page
  let heldAt = 0;
  let holding: { timer: ReturnType<typeof setTimeout>; x: number; y: number } | null = null;
  const letGo = () => {
    if (holding) clearTimeout(holding.timer);
    holding = null;
  };
  const canvas = map.getCanvasContainer();
  canvas.addEventListener("touchstart", (event) => {
    letGo();
    if (event.touches.length !== 1) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.touches[0].clientX - rect.left;
    const y = event.touches[0].clientY - rect.top;
    holding = {
      x,
      y,
      timer: setTimeout(() => {
        holding = null;
        heldAt = Date.now();
        const at = map.unproject([x, y]);
        events.held({ latitude: at.lat, longitude: at.lng, x, y });
      }, HOLD_MS),
    };
  }, { passive: true });
  canvas.addEventListener("touchmove", (event) => {
    if (!holding) return;
    const rect = canvas.getBoundingClientRect();
    const touch = event.touches[0];
    if (event.touches.length !== 1 || Math.hypot(touch.clientX - rect.left - holding.x, touch.clientY - rect.top - holding.y) > HOLD_SLACK) letGo();
  }, { passive: true });
  canvas.addEventListener("touchend", letGo, { passive: true });
  canvas.addEventListener("touchcancel", letGo, { passive: true });
  map.on("contextmenu", (event) => {
    event.originalEvent?.preventDefault();   // (the map's own menu, not the browser's)
    if (Date.now() - heldAt < 1000) return;   // (a phone may say "other button" after a long press: once is enough)
    events.held({ latitude: event.lngLat.lat, longitude: event.lngLat.lng, x: event.point.x, y: event.point.y });
  });

  map.on("moveend", () => events.moved());   // (the end of a zoom, a turn or a tilt is one too)
  map.on("click", (event) => {
    // (something official drawn as an area or a road, or a request's area, is told as itself; anything else is the map)
    const layers = PRESSABLE.filter((id) => map.getLayer(id));
    const [hit] = layers.length ? map.queryRenderedFeatures(event.point, { layers }) : [];
    const id = hit?.properties?.id;
    if (typeof id === "string") return events.shape(hit.source === "requests" ? "requests" : "official", id);
    events.pressed();
  });
  const turned = () => events.turned(Math.abs(map.getBearing()) > 0.5 || (!deep && map.getPitch() > 0.5));
  map.on("rotateend", turned);
  map.on("pitchend", turned);

  // Light or dark, as the page is: when it changes, the other style, and what was drawn drawn again on it.
  let dark = darkLook();
  const restyle = () => {
    const now = darkLook();
    if (now === dark) return;
    dark = now;
    map.once("style.load", () => {
      dress();
      if (deep) depth(true);
    });
    // (whole, so that the style's load is told and what is drawn goes back on: Mapbox's types ask for fonts it never needs)
    map.setStyle(styleFor(dark), { diff: false, localFontFamily: MAP_FONT } as never);
  };
  const look = typeof MutationObserver === "undefined" ? null : new MutationObserver(restyle);
  if (typeof document !== "undefined") look?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const phone = typeof window === "undefined" || !window.matchMedia ? null : window.matchMedia("(prefers-color-scheme: dark)");
  phone?.addEventListener("change", restyle);

  return {
    setView: (center, zoom) => void map.jumpTo({ center: [center.longitude, center.latitude], zoom: zoom + ITS_ZOOM }),
    flyTo(center, zoom) {
      const to = { center: [center.longitude, center.latitude] as [number, number], ...(zoom === undefined ? {} : { zoom: zoom + ITS_ZOOM }) };
      if (reducedMotion()) map.jumpTo(to);
      else map.flyTo({ ...to, speed: 1.6, essential: false });
    },
    state() {
      const bounds = map.getBounds();
      const center = map.getCenter();
      return {
        zoom: map.getZoom() - ITS_ZOOM,
        latitude: center.lat,
        longitude: center.lng,
        bearing: map.getBearing(),
        pitch: map.getPitch(),
        across: Math.max(1, Math.min(element.clientWidth, element.clientHeight)),
        box: { west: bounds?.getWest() ?? -180, south: bounds?.getSouth() ?? -85, east: bounds?.getEast() ?? 180, north: bounds?.getNorth() ?? 85 },
      };
    },
    draw,
    heat: (points) => set("heat", pointsOf(points)),
    outline: (ring) => set("outline", shapeOf(ring)),
    official: (shapes) => set("official", officialOf(shapes)),
    requests: (areas) => set("requests", requestsOf(areas)),
    reach: (ring) => set("reach", shapeOf(ring)),
    cones: (rings) => set("cones", conesOf(rings)),
    depth,
    north() {
      const back = { bearing: 0, ...(deep ? {} : { pitch: 0 }), duration: reducedMotion() ? 0 : 400 };
      map.easeTo(back);
    },
    keepInView(position, clear = CLEAR) {
      const at = map.project([position.longitude, position.latitude]);
      const by = nudgeFor(at, element.clientWidth, element.clientHeight, clear);
      if (by.x || by.y) map.panBy([by.x, by.y], { duration: reducedMotion() ? 0 : 200 });
    },
    resized: () => map.resize(),
    destroy() {
      letGo();
      look?.disconnect();
      phone?.removeEventListener("change", restyle);
      draw([]);
      opened.destroy();
    },
  };
};
