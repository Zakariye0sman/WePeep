// Whose map the site shows: Google's, once the site has a key for Google Maps, and otherwise the map it has always
// shown (OpenStreetMap's, served from this site). The owner decided on 9 October 2026 to use a customised Google map;
// it needs a Google Cloud account with billing, which is the owner's (docs/features/map.md, "Google Maps, once there is a key").
//
// The key is a PUBLIC one: it is sent to every reader's browser, which is how Google Maps works. It is kept safe by
// what Google is told it may be used for: this site's address only, and the Maps JavaScript API only.
//
// (NEXT_PUBLIC_ settings are written into the site when it is built: after the key is set, the site is built again.)

/**
 * Google's own way of trying its map with no account: the map is shown darkened, with "For development purposes
 * only" across it. For looking at the site on this computer before the owner has a key; never for the live site.
 */
export const GOOGLE_KEYLESS = "keyless";

const raw = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? "").trim();

/** The key, or null when the site does not use Google's map. */
export const GOOGLE_MAPS_KEY: string | null = raw || null;

/** Whether the site's maps are Google's (when there is no Mapbox token). Everything that says what the map is follows this. */
export const googleMaps = GOOGLE_MAPS_KEY !== null && (process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "").trim() === "";

// ---------------------------------------------------------------- Mapbox
//
// The owner, 22 October 2026: "For the custom map use Mapbox Studio". Once the site has a Mapbox access token, the map
// is Mapbox's, in the style the owner made in Mapbox Studio, and it comes before Google's or OpenStreetMap's. The token
// is a PUBLIC one ("pk."), sent to every reader's browser as Mapbox's maps work; it is kept safe by the addresses it is
// limited to in the owner's Mapbox account (this site's). docs/features/map.md, "Mapbox, once there is a token".

/** The Mapbox access token, or null when the site does not use Mapbox. */
export const MAPBOX_TOKEN: string | null = (process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "").trim() || null;

/** The style made in Mapbox Studio ("mapbox://styles/<account>/<style>"), or Mapbox's own streets until there is one. */
export const MAPBOX_STYLE: string = (process.env.NEXT_PUBLIC_MAPBOX_STYLE ?? "").trim() || "mapbox://styles/mapbox/streets-v12";

/** Whether the site's maps are Mapbox's. Everything that says what the map is (the policies too) follows this. */
export const mapboxMaps = MAPBOX_TOKEN !== null;

/**
 * A Map ID made in Google Cloud, if the owner made one: its look is then the one set there (Google's "cloud-based
 * map styling"). Without one, the look is this site's own (lib/places/map-style.ts).
 */
export const GOOGLE_MAP_ID: string | null = (process.env.NEXT_PUBLIC_GOOGLE_MAP_ID ?? "").trim() || null;
