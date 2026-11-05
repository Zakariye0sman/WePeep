// What the Discover page's map needs from whatever draws the map: Mapbox, with the owner's Mapbox Studio style
// (maps/mapbox-engine.ts), or Leaflet over OpenStreetMap (maps/leaflet-engine.ts). The page itself (components/maps/news-map.tsx) is the same for both: the bubbles,
// the radius slider, the news that opens. (lib/places/map-provider.ts says which one the site uses.)
import type { Bubble, Position } from "@/lib/places/news-map";
import type { OfficialKind } from "@/lib/places/official";

/** Something of the site's own drawn on the map at a spot: its HTML, its look (a class), its size, its name. */
export type HtmlMarker = Position & { html: string; className: string; size: number; name: string; onPress?: () => void };

/** A post on the heatmap: where it is, and how much it counts (the newer, the more: components/maps/news-map.tsx). */
export type HeatPoint = { latitude: number; longitude: number; weight: number };

/** Something official with a spot on the map (lib/places/official.ts). `name` is said as text, never written as HTML. */
export type OfficialMark = { id: string; kind: OfficialKind; latitude: number; longitude: number; name: string };

export type EngineEvents = {
  /** The map came to rest (after being moved or zoomed, by the reader or by the page). */
  moved(): void;
  /** The reader pressed the map itself (not a bubble). */
  pressed(): void;
  /** The map could not be shown at all (Mapbox refused the token, say). */
  failed(): void;
};

export type Engine = {
  /** Puts the middle of the map here, at this zoom, at once. */
  setView(center: Position, zoom: number): void;
  /** Changes the zoom at once, about the middle. */
  zoomTo(zoom: number): void;
  /** Where the map is: its zoom, the latitude of its middle, and the smaller of its width and height in pixels. */
  state(): { zoom: number; latitude: number; across: number };
  /** Draws these bubbles in place of the ones before. `onPress`: what pressing one does. */
  draw(bubbles: readonly Bubble[], onPress: (bubble: Bubble) => void): void;
  /** The heatmap, for these posts in place of the ones before (none: no heat). */
  heat(points: readonly HeatPoint[]): void;
  /** The marks for what is official, in place of the ones before (none: no marks). */
  official(marks: readonly OfficialMark[], onPress: (id: string) => void): void;
  /** Moves the map, if need be, so that this spot is clear of what lies over the map's edges (`nudgeFor`). */
  keepInView(position: Position): void;
  /** The map's box has changed size. */
  resized(): void;
  destroy(): void;
};

export type OpenEngine = (element: HTMLElement, events: EngineEvents) => Promise<Engine>;

/** What lies over the map's edges, in pixels: the names of places along the top; the radius slider, and the map's own
 *  credit under it, along the foot (with room for a bubble's half and its name under it). (The time and the heat, over
 *  the slider, are not shown while a bubble's news is open, which is when a bubble is kept in view.) */
const CLEAR = { top: 72, side: 48, bottom: 150 };

/**
 * How far to move the map (as its middle moves: each map's `panBy`) so that a point on it, in pixels from
 * its top left, is clear of what lies over its edges. Nothing, if it already is; on a map too small for that, to the
 * middle.
 */
export function nudgeFor(point: { x: number; y: number }, width: number, height: number) {
  const along = (at: number, size: number, before: number, after: number) => {
    if (size < before + after) return at - size / 2;
    if (at < before) return at - before;
    if (at > size - after) return at - (size - after);
    return 0;
  };
  return { x: along(point.x, width, CLEAR.side, CLEAR.side), y: along(point.y, height, CLEAR.top, CLEAR.bottom) };
}
