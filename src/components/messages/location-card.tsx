// A place shared in a message (lib/messages/index.ts, "Location"): a small picture of it from Mapbox's Static Images
// API, in the owner's style, with a pin, its name in words, and a link to open it in the phone's maps. Mapbox only
// (the owner, 8 November 2026): with no token there is no picture, only the name and the link. Mapbox's credit is on
// the picture, as its terms ask.
import { serverT } from "@/lib/site/i18n-server";
import { MAPBOX_STYLE, MAPBOX_TOKEN } from "@/lib/places/map-provider";

const ZOOM = 15;
const WIDTH = 256;
const HEIGHT = 144;

/** Mapbox's picture of the spot, twice as sharp for phones' screens, or null with no token. */
function pictureOf(latitude: number, longitude: number): string | null {
  if (!MAPBOX_TOKEN) return null;
  const style = MAPBOX_STYLE.replace(/^mapbox:\/\/styles\//, "");
  const spot = `${longitude.toFixed(5)},${latitude.toFixed(5)}`;
  return `https://api.mapbox.com/styles/v1/${style}/static/pin-s+08753a(${spot})/${spot},${ZOOM},0/${WIDTH}x${HEIGHT}@2x?access_token=${encodeURIComponent(MAPBOX_TOKEN)}&attribution=false&logo=false`;
}

export async function LocationCard({ latitude, longitude, label }: { latitude: number; longitude: number; label: string | null }) {
  const t = await serverT();
  const picture = pictureOf(latitude, longitude);
  const open = `https://maps.apple.com/?ll=${latitude},${longitude}&q=${encodeURIComponent(label ?? `${latitude},${longitude}`)}`;
  return (
    <div className="mb-2 overflow-hidden rounded-2xl bg-surface bg-paper text-ink" data-location>
      {picture ? (
        <div className="relative h-36 w-64 max-w-full overflow-hidden" role="img" aria-label={t("A map of {place}", { place: label ?? t("the place shared") })}>
          {/* eslint-disable-next-line @next/next/no-img-element -- Mapbox's static picture of the place */}
          <img src={picture} alt="" width={WIDTH} height={HEIGHT} loading="lazy" className="h-full w-full object-cover" />
          <span className="absolute bottom-0 right-0 bg-paper/85 px-1 text-[10px] text-ink-soft">© Mapbox © OpenStreetMap</span>
        </div>
      ) : null}
      <p className="px-3 py-2 text-sm">
        <span className="font-semibold">{label ?? t("A place")}</span> ·{" "}
        <a href={open} target="_blank" rel="noopener noreferrer" className="link">{t("Open in a map")}</a>
      </p>
    </div>
  );
}
