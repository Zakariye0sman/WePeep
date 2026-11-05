// The map drawn with Mapbox (the owner, 22 October 2026: "For the custom map use Mapbox Studio, and use a Dynamic
// Heatmaps and use Custom Location Markers"), once the site has a Mapbox access token (lib/places/map-provider.ts). Its look is
// the style the owner makes in Mapbox Studio (NEXT_PUBLIC_MAPBOX_STYLE), or Mapbox's own streets until there is one.
// It draws the Discover page's map (openMapboxMap) and a place's small one (components/maps/places-map.tsx).
//
// - The heatmap is Mapbox's own layer, in the colours and reach of the one drawn on the free map (maps/leaflet-heat.ts):
//   the posts as points, each weighed by how recent it is (components/maps/news-map.tsx), a few in one spot amber and many
//   red, fading away by street level, where the markers take over. It follows the posts as they change (the time chosen
//   on the map) and the map as it moves.
// - The markers are this site's own (maps/bubble.ts): a round picture of the newest post at a spot, ringed by what kind
//   of post it is, with how many are there and the place's name.
// - The map is flat (Mercator, as the radius and the bubbles reckon it: lib/places/news-map.ts) whatever the style asks, and is
//   never turned or tilted, by fingers, mouse or keys.
// Mapbox's logo and credit stay in their corner, as its terms ask. Its performance figures are not sent (what it sends
// and keeps in a reader's browser all the same is in the Privacy and Cookie policies). What the Discover page needs of
// it: maps/engine.ts. (Mapbox counts zoom on tiles twice the size of the others', so its zoom is one less for the same
// view.)
import "mapbox-gl/dist/mapbox-gl.css";

import { BUBBLE, OFFICIAL_MARK, bubbleHtml, officialHtml } from "@/components/maps/bubble";
import { nudgeFor, type HeatPoint, type OpenEngine } from "@/components/maps/engine";
import type { HtmlMarker } from "@/components/maps/google";
import { HEAT_COLOURS, HEAT_FULL_UNTIL, HEAT_GONE_AT, HEAT_OPACITY, HEAT_REACH, ONE_POST } from "@/components/maps/leaflet-heat";
import { MAPBOX_STYLE, MAPBOX_TOKEN } from "@/lib/places/map-provider";
import { bubbleName, type Position } from "@/lib/places/news-map";

/** Mapbox's zoom for the same view as the others' (its tiles are twice as large). */
export const ITS_ZOOM = -1;
/** How long the style may take to come before the map is given up (a style that never comes is never retried). */
const STYLE_MS = 30_000;
/** Mapbox's heatmap adds up the posts at a spot, each its weight times the intensity times its shader's Gaussian at the
 *  centre (GAUSS); the free map's drawing adds a little less with each one. The intensity is set so that three new
 *  posts at one spot come to what they do on the free map: a handful amber, many red, on both. */
const GAUSS = 0.3989422804014327;
const INTENSITY = (1 - (1 - ONE_POST) ** 3) / 3 / GAUSS;

/**
 * A Mapbox map in the owner's style, in this box, once it is up. `cooperative`: for a map inside a page that scrolls
 * (two fingers, or Ctrl and the wheel, move it). The opening fails if the map cannot be had; a token refused after
 * that tells `failed`. `mark` puts the site's own markers on it, in place of the ones before.
 */
export async function openMapbox(element: HTMLElement, options: { center: Position; zoom: number; cooperative?: boolean; failed?: () => void }) {
  const mapboxgl = (await import("mapbox-gl")).default;
  mapboxgl.accessToken = MAPBOX_TOKEN ?? "";
  const map = new mapboxgl.Map({
    container: element,
    style: MAPBOX_STYLE,
    projection: "mercator",
    center: [options.center.longitude, options.center.latitude],
    zoom: options.zoom + ITS_ZOOM,
    attributionControl: true,
    performanceMetricsCollection: false,
    cooperativeGestures: options.cooperative ?? false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();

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

  /** A set of markers, each replaced whole when the set is drawn again. */
  const markSet = () => {
    let marks: { remove(): void }[] = [];
    return (markers: readonly HtmlMarker[]) => {
      for (const one of marks) one.remove();
      marks = markers.map((marker) => {
        const face = document.createElement("div");
        face.className = marker.className;
        face.innerHTML = marker.html;
        face.style.width = face.style.height = `${marker.size}px`;
        face.title = marker.name;
        face.setAttribute("aria-label", marker.name);
        face.setAttribute("role", marker.onPress ? "button" : "img");
        if (marker.onPress) {
          const press = marker.onPress;
          face.tabIndex = 0;
          // (a press on a marker is not a press on the map)
          face.addEventListener("click", (event) => {
            event.stopPropagation();
            press();
          });
          face.addEventListener("keydown", (event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            press();
          });
        }
        return new mapboxgl.Marker({ element: face, anchor: "center" }).setLngLat([marker.longitude, marker.latitude]).addTo(map);
      });
    };
  };
  const mark = markSet();

  return {
    mapboxgl,
    map,
    mark,
    markSet,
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

/** The Discover page's map, on Mapbox (what the page needs of it: maps/engine.ts). */
export const openMapboxMap: OpenEngine = async (element, events) => {
  const opened = await openMapbox(element, { center: { latitude: 20, longitude: 0 }, zoom: 2, failed: () => events.failed() });
  const { map, mark } = opened;
  const markOfficial = opened.markSet();

  // the heat, under the markers (which are not layers: they sit over the map)
  map.addSource("heat", { type: "geojson", data: pointsOf([]) });
  const colours: unknown[] = ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(8, 117, 58, 0)"];
  for (const [at, colour] of HEAT_COLOURS) colours.push(at, colour);
  map.addLayer({
    id: "heat",
    type: "heatmap",
    source: "heat",
    maxzoom: HEAT_GONE_AT + ITS_ZOOM,
    paint: {
      "heatmap-weight": ["get", "weight"],
      "heatmap-intensity": INTENSITY,
      "heatmap-color": colours as never,
      "heatmap-radius": HEAT_REACH,
      "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], HEAT_FULL_UNTIL + ITS_ZOOM, HEAT_OPACITY, HEAT_GONE_AT + ITS_ZOOM, 0],
    },
  });

  map.on("moveend", () => events.moved());   // (the end of a zoom is one too)
  map.on("click", () => events.pressed());

  return {
    setView: (center, zoom) => void map.jumpTo({ center: [center.longitude, center.latitude], zoom: zoom + ITS_ZOOM }),
    zoomTo: (zoom) => void map.jumpTo({ zoom: zoom + ITS_ZOOM }),
    state: () => ({ zoom: map.getZoom() - ITS_ZOOM, latitude: map.getCenter().lat, across: Math.max(1, Math.min(element.clientWidth, element.clientHeight)) }),
    draw(bubbles, onPress) {
      mark(bubbles.map((bubble) => ({ latitude: bubble.latitude, longitude: bubble.longitude, html: bubbleHtml(bubble), className: "news-bubble", size: BUBBLE, name: bubbleName(bubble), onPress: () => onPress(bubble) })));
    },
    heat(points) {
      const source = map.getSource("heat") as { setData(data: unknown): void } | undefined;
      source?.setData(pointsOf(points));
    },
    official(marks, onPress) {
      markOfficial(marks.map((one) => ({ latitude: one.latitude, longitude: one.longitude, html: officialHtml(one.kind), className: "official-mark", size: OFFICIAL_MARK, name: one.name, onPress: () => onPress(one.id) })));
    },
    keepInView(position) {
      const at = map.project([position.longitude, position.latitude]);
      const by = nudgeFor(at, element.clientWidth, element.clientHeight);
      if (by.x || by.y) map.panBy([by.x, by.y], { duration: 200 });
    },
    resized: () => map.resize(),
    destroy() {
      markOfficial([]);
      opened.destroy();
    },
  };
};
