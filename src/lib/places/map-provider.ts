// Whose map the site shows: Mapbox's, once the site has a Mapbox token, and none without one. (Google Maps, built on 9
// October 2026 and never given a key, was taken out on 5 November 2026. The owner, 8 and 12 November 2026: Mapbox only;
// OpenStreetMap's data may be used, as for the protected places (lib/places/protect.ts), but its map is never shown to
// anyone, nor linked to.)
//
// (NEXT_PUBLIC_ settings are written into the site when it is built: after the token is set, the site is built again.)
//
// The owner, 22 October 2026: "For the custom map use Mapbox Studio". Once the site has a Mapbox access token, the map
// is Mapbox's, in the style the owner made in Mapbox Studio, in place of OpenStreetMap's. The token
// is a PUBLIC one ("pk."), sent to every reader's browser as Mapbox's maps work; it is kept safe by the addresses it is
// limited to in the owner's Mapbox account (this site's). docs/features/map.md, "Mapbox, once there is a token".

/** The Mapbox access token, or null when the site does not use Mapbox. */
export const MAPBOX_TOKEN: string | null = (process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "").trim() || null;

/** The style made in Mapbox Studio ("mapbox://styles/<account>/<style>"), or Mapbox's own streets until there is one. */
export const MAPBOX_STYLE: string = (process.env.NEXT_PUBLIC_MAPBOX_STYLE ?? "").trim() || "mapbox://styles/mapbox/streets-v12";
/** The same for the dark look (the owner's map spec: "base map light/dark"), or Mapbox's own dark one until there is one. */
export const MAPBOX_STYLE_DARK: string = (process.env.NEXT_PUBLIC_MAPBOX_STYLE_DARK ?? "").trim() || "mapbox://styles/mapbox/dark-v11";

/** Whether the site's maps are Mapbox's. Everything that says what the map is (the policies too) follows this. */
export const mapboxMaps = MAPBOX_TOKEN !== null;

