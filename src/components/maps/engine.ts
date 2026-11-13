// What the Discover page's map needs from whatever draws the map: Mapbox, with the owner's Mapbox Studio style
// (maps/mapbox-engine.ts), the only map since 8 November 2026 (the owner). The page itself (components/maps/news-map.tsx)
// decides what is on it: the marks (maps/marks.ts), the heat, what official bodies say covers an area or a road, the
// areas "Anyone nearby?" asks to have covered, a watched place's reach, an event's outline. (lib/places/map-provider.ts
// says whether the site has one.)
import type { Drawn } from "@/components/maps/marks";
import type { Position } from "@/lib/places/news-map";

/** A post on the heatmap: where it is, and how much it counts (the newer, the more: lib/places/news-map.ts). */
export type HeatPoint = { latitude: number; longitude: number; weight: number };

/** Something official that covers an area or a stretch of road (lib/places/official.ts, shape): drawn under the marks,
 *  hatched and outlined (the owner's map spec), red only when it is serious, grey for a closure. */
export type OfficialShape = { id: string; type: "area" | "line"; points: [number, number][]; tone: "serious" | "notice" | "closed" };
/** An "Anyone nearby?" request: the area it asks to have covered, as a closed ring of [longitude, latitude]. */
export type RequestArea = { id: string; ring: [number, number][] };

/** Where the map is: its zoom (on 256-pixel tiles, as lib/places/news-map.ts reckons), its middle, how it is turned and
 *  tilted, the smaller of its width and height in pixels, and the box it shows. */
export type MapState = Position & { zoom: number; bearing: number; pitch: number; across: number; box: { west: number; south: number; east: number; north: number } };

export type EngineEvents = {
  /** The map came to rest (after being moved, zoomed or turned, by the reader or by the page). */
  moved(): void;
  /** The reader pressed the map itself (not a mark). */
  pressed(): void;
  /** The reader held a finger on the map, or pressed it with the other mouse button: where, and where on the screen. */
  held(at: Position & { x: number; y: number }): void;
  /** The map was turned from north, or tilted, or put back. */
  turned(turned: boolean): void;
  /** The map could not be shown at all (Mapbox refused the token, say). */
  failed(): void;
  /** The reader pressed something official drawn as an area or a road, or a request's area: which. */
  shape(set: "official" | "requests", id: string): void;
};

export type Engine = {
  /** Puts the middle of the map here, at this zoom, at once. */
  setView(center: Position, zoom: number): void;
  /** Takes the map here (smoothly, unless the device asks for less motion). */
  flyTo(center: Position, zoom?: number): void;
  state(): MapState;
  /** Draws these marks in place of the ones before; a mark drawn the same as before is left as it is. */
  draw(marks: readonly Drawn[]): void;
  /** The heatmap, for these posts in place of the ones before (none: no heat). */
  heat(points: readonly HeatPoint[]): void;
  /** An event's outline ([longitude, latitude], closed), or none. */
  outline(ring: readonly [number, number][] | null): void;
  /** What official bodies say covers an area or a road, in place of what was drawn before. */
  official(shapes: readonly OfficialShape[]): void;
  /** The areas requests ask to have covered, in place of the ones before. */
  requests(areas: readonly RequestArea[]): void;
  /** A watched place's reach (a closed ring), or none. */
  reach(ring: readonly [number, number][] | null): void;
  /** On an event's map, which way each report was filmed: cones (closed rings), in place of the ones before. */
  cones(rings: readonly [number, number][][]): void;
  /** Buildings and the lie of the land in three dimensions, tilted; or flat again. */
  depth(on: boolean): void;
  /** Turns the map back to north (and flat, unless it is in three dimensions). */
  north(): void;
  /** Moves the map, if need be, so that this spot is clear of what lies over its edges (`nudgeFor`). */
  keepInView(position: Position, clear?: Clear): void;
  /** The map's box has changed size. */
  resized(): void;
  destroy(): void;
};

export type OpenEngine = (element: HTMLElement, events: EngineEvents) => Promise<Engine>;

/** What lies over the map's edges, in pixels: the bars along the top (its search, its time and its kinds), the buttons
 *  down the right, and the start of the list along the foot, with Mapbox's credit under it. */
export type Clear = { top: number; side: number; right: number; bottom: number };
export const CLEAR: Clear = { top: 152, side: 32, right: 64, bottom: 72 };

/**
 * How far to move the map (as its middle moves: `panBy`) so that a point on it, in pixels from its top left, is clear
 * of what lies over its edges. Nothing, if it already is; on a map too small for that, to the middle.
 */
export function nudgeFor(point: { x: number; y: number }, width: number, height: number, clear: Clear = CLEAR) {
  const along = (at: number, size: number, before: number, after: number) => {
    if (size < before + after) return at - size / 2;
    if (at < before) return at - before;
    if (at > size - after) return at - (size - after);
    return 0;
  };
  return { x: along(point.x, width, clear.side, clear.right), y: along(point.y, height, clear.top, clear.bottom) };
}
