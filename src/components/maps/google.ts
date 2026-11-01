// Google Maps, in Prosophic's own look (lib/places/map-style.ts), for when the site has a key for it (lib/places/map-provider.ts).
//
// What Google's rules ask, and how it is met here:
//   - its logo and its credit ("Map data ©Google", Terms) stay on the map, never covered, hidden or moved: the site's
//     own things on the map (the radius slider, the news that opens) sit clear of the foot of the map, and the map is
//     made smaller to make room for the news rather than having the news laid over it (components/maps/news-map.tsx);
//   - the map is loaded from Google by the reader's browser, never copied or kept by this site;
//   - the site's Terms and Privacy Policy say that Google Maps is used, and point to Google's own.
// The bubbles are the site's own, drawn on the map in the reader's browser: what they show is never sent to Google.
import { BUBBLE, bubbleHtml } from "@/components/maps/bubble";
import { nudgeFor, type OpenEngine } from "@/components/maps/engine";
import { GOOGLE_KEYLESS, GOOGLE_MAPS_KEY, GOOGLE_MAP_ID } from "@/lib/places/map-provider";
import { mapBackground, mapStyle } from "@/lib/places/map-style";
import { bubbleName, type Position } from "@/lib/places/news-map";

type Maps = typeof google.maps;

declare global {
  interface Window {
    prosophicMapsReady?: () => void;
    /** Google calls this when it refuses the key (wrong, not allowed on this address, billing not set up). */
    gm_authFailure?: () => void;
  }
}

let loading: Promise<Maps> | null = null;
const refused = new Set<() => void>();

/** Google's map code, loaded once for the whole visit, from Google, when a map is first opened. */
export function loadGoogleMaps(): Promise<Maps> {
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  loading ??= new Promise<Maps>((resolve, reject) => {
    if (!GOOGLE_MAPS_KEY) return reject(new Error("The site has no key for Google Maps."));
    window.prosophicMapsReady = () => {
      void window.google.maps.importLibrary("maps").then(() => resolve(window.google.maps), reject);
    };
    window.gm_authFailure = () => {
      for (const failed of refused) failed();
    };
    const asked = new URLSearchParams({ v: "weekly", loading: "async", callback: "prosophicMapsReady" });
    if (GOOGLE_MAPS_KEY !== GOOGLE_KEYLESS) asked.set("key", GOOGLE_MAPS_KEY);
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?${asked}`;
    script.async = true;
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("Google Maps could not be reached."));
    };
    document.head.append(script);
  });
  return loading;
}

/** Something of the site's own drawn on the map at a spot: its HTML, its look (a class), its size, its name. */
export type HtmlMarker = Position & { html: string; className: string; size: number; name: string; onPress?: () => void };

/** The site's own things on a Google map, as plain HTML at their spots (Google's "overlay", which it moves with the map). */
function htmlMarkers(maps: Maps, map: google.maps.Map) {
  class Layer extends maps.OverlayView {
    private items: { marker: HtmlMarker; element: HTMLDivElement }[] = [];
    private waiting: HtmlMarker[] = [];

    onAdd() {
      this.build(this.waiting);
    }

    draw() {
      const projection = this.getProjection();
      if (!projection) return;
      for (const { marker, element } of this.items) {
        const point = projection.fromLatLngToDivPixel(new maps.LatLng(marker.latitude, marker.longitude));
        if (point) element.style.transform = `translate(${Math.round(point.x - marker.size / 2)}px, ${Math.round(point.y - marker.size / 2)}px)`;
      }
    }

    onRemove() {
      this.empty();
    }

    private empty() {
      for (const { element } of this.items) element.remove();
      this.items = [];
    }

    build(markers: HtmlMarker[]) {
      this.empty();
      const pane = this.getPanes()?.overlayMouseTarget;
      if (!pane) {
        this.waiting = markers;   // (drawn as soon as the map is ready for them)
        return;
      }
      this.items = markers.map((marker, index) => {
        const element = document.createElement("div");
        element.className = marker.className;
        element.innerHTML = marker.html;
        element.title = marker.name;
        element.setAttribute("aria-label", marker.name);
        // (the first, the newest, lies on top)
        Object.assign(element.style, { position: "absolute", left: "0", top: "0", width: `${marker.size}px`, height: `${marker.size}px`, zIndex: String(markers.length - index) });
        if (marker.onPress) {
          const press = marker.onPress;
          element.setAttribute("role", "button");
          element.tabIndex = 0;
          element.addEventListener("click", press);
          element.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              press();
            }
          });
          maps.OverlayView.preventMapHitsFrom(element);   // (a press on it is not a press on the map)
        }
        pane.append(element);
        return { marker, element };
      });
      this.draw();
    }

    /** Where a spot is on the map's box, in pixels from its top left (null until the map is drawn). */
    pointOf(position: Position) {
      return this.getProjection()?.fromLatLngToContainerPixel(new maps.LatLng(position.latitude, position.longitude)) ?? null;
    }
  }
  const layer = new Layer();
  layer.setMap(map);
  return layer;
}

/**
 * A Google map in the site's look, in this box. `gestures`: "greedy" for a map that is the whole screen (one finger
 * moves it), "cooperative" for one inside a page that scrolls (two fingers, or Ctrl and the wheel, move it).
 */
export async function openGoogleMap(element: HTMLElement, options: { center: Position; zoom: number; gestures: "greedy" | "cooperative"; failed?: () => void }) {
  if (options.failed) refused.add(options.failed);
  const maps = await loadGoogleMaps();
  const dark = () => document.documentElement.dataset.theme === "dark";
  // (in a box of its own inside the one it is given, so that taking it away never takes another map with it)
  const inner = document.createElement("div");
  inner.style.cssText = "width: 100%; height: 100%;";
  element.append(inner);
  const map = new maps.Map(inner, {
    center: { lat: options.center.latitude, lng: options.center.longitude },
    zoom: options.zoom,
    // (none of Google's own buttons: the slider is how the map is brought closer; Google's logo and credit stay)
    disableDefaultUI: true,
    keyboardShortcuts: false,
    clickableIcons: false,
    gestureHandling: options.gestures,
    isFractionalZoomEnabled: true,
    minZoom: 2,
    maxZoom: 18,
    backgroundColor: mapBackground(dark()),
    ...(GOOGLE_MAP_ID ? { mapId: GOOGLE_MAP_ID } : { styles: mapStyle(dark()) }),
  });
  // (the map follows the page between light and dark)
  const look = new MutationObserver(() => {
    if (!GOOGLE_MAP_ID) map.setOptions({ styles: mapStyle(dark()), backgroundColor: mapBackground(dark()) });
  });
  look.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const layer = htmlMarkers(maps, map);
  return {
    maps,
    map,
    layer,
    destroy() {
      if (options.failed) refused.delete(options.failed);
      look.disconnect();
      layer.setMap(null);
      maps.event.clearInstanceListeners(map);
      inner.remove();
    },
  };
}

/** The Discover page's map, on Google (what the page needs of it: maps/engine.ts). */
export const openGoogleNewsMap: OpenEngine = async (element, events) => {
  const opened = await openGoogleMap(element, { center: { latitude: 0, longitude: 0 }, zoom: 2, gestures: "greedy", failed: () => events.failed() });
  const { map, layer } = opened;
  map.addListener("idle", () => events.moved());   // (the map has come to rest after a move or a zoom)
  map.addListener("click", () => events.pressed());
  const across = () => Math.max(1, Math.min(element.clientWidth, element.clientHeight));
  return {
    setView(center, zoom) {
      map.moveCamera({ center: { lat: center.latitude, lng: center.longitude }, zoom });
    },
    zoomTo: (zoom) => map.moveCamera({ zoom }),
    state: () => ({ zoom: map.getZoom() ?? 2, latitude: map.getCenter()?.lat() ?? 0, across: across() }),
    draw(bubbles, onPress) {
      layer.build(bubbles.map((bubble) => ({ latitude: bubble.latitude, longitude: bubble.longitude, html: bubbleHtml(bubble), className: "news-bubble", size: BUBBLE, name: bubbleName(bubble), onPress: () => onPress(bubble) })));
    },
    // (Google retired the heatmap of its Maps JavaScript API: on Google's map there is none; Mapbox's and Leaflet's have it)
    heat() {},
    // (what is official is listed all the same: components/maps/official-list.tsx. This map is not the one in use.)
    official() {},
    keepInView(position) {
      const point = layer.pointOf(position);
      if (!point) return map.panTo({ lat: position.latitude, lng: position.longitude });
      const by = nudgeFor(point, element.clientWidth, element.clientHeight);
      if (by.x || by.y) map.panBy(by.x, by.y);
    },
    resized() {
      /* Google watches its box itself */
    },
    destroy: () => opened.destroy(),
  };
};
