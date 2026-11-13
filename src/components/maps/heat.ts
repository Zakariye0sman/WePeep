// How the heatmap looks on the Mapbox map (the owner, 22 October 2026: "use a Dynamic Heatmaps"): where posts are thick
// on the ground the map glows, from the site's green through lime and amber to red. One new post is a soft green, a few
// in one spot amber, many red; an older post adds less (news-map.tsx, heatWeight). The owner's map spec, 12 November 2026:
// "the heatmap replaces bubbles when zoomed far out": it is the map of a region, and gives way to the groups with how
// many they hold as the map comes to a city (lib/places/map-layers.ts, BAND_FROM). Drawn by Mapbox's own heatmap layer
// (maps/mapbox-engine.ts).

/** The colours, by how much the posts at a spot add up to: a little a soft green, then lime and amber, and red for
 *  many. (The first stop is above 0: Mapbox's gradient has one of its own at 0.) */
export const HEAT_COLOURS: [number, string][] = [
  [0.02, "rgba(8, 117, 58, 0)"],
  [0.2, "rgba(8, 117, 58, 0.85)"],
  [0.45, "#a3e635"],
  [0.7, "#f59e0b"],
  [1, "#dc2626"],
];
/** How much one new post adds at its spot, of the whole gradient (an older one less: its weight). */
export const ONE_POST = 0.3;
/** How far a post's glow reaches, in pixels: well past its mark (40 to 60 across: lib/places/map-layers.ts). */
export const HEAT_REACH = 72;

/** How strongly the heat is shown: fully over a region (to BAND_FROM.city), fading to nothing by HEAT_GONE_AT, early in
 *  a city's zoom, where the groups say it better. */
export const HEAT_OPACITY = 0.85;
export const HEAT_FULL_UNTIL = 9;
export const HEAT_GONE_AT = 11;

/** How strongly the heat shows at a zoom. */
export function heatOpacityAt(zoom: number): number {
  if (zoom <= HEAT_FULL_UNTIL) return HEAT_OPACITY;
  if (zoom >= HEAT_GONE_AT) return 0;
  return (HEAT_OPACITY * (HEAT_GONE_AT - zoom)) / (HEAT_GONE_AT - HEAT_FULL_UNTIL);
}
