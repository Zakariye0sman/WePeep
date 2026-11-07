// A place shared in a message (lib/messages/index.ts, "Location"): a small map of it, from this site's own copy of
// OpenStreetMap's tiles (so a reader's browser asks this site, never anyone else), with a pin, its name in words, and a
// link to open it in a map. The map's credit is on it, as OpenStreetMap's rules ask of any map drawn from their tiles.
import { serverT } from "@/lib/site/i18n-server";
const ZOOM = 16;
const TILE = 256;

/** Where a point falls among the map's tiles at this zoom: which tile, and how far into it (in tiles). */
function tileOf(latitude: number, longitude: number): { x: number; y: number } {
  const n = 2 ** ZOOM;
  const radians = (latitude * Math.PI) / 180;
  return { x: ((longitude + 180) / 360) * n, y: ((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * n };
}

export async function LocationCard({ latitude, longitude, label }: { latitude: number; longitude: number; label: string | null }) {
  const t = await serverT();
  const { x, y } = tileOf(latitude, longitude);
  // (four tiles around the point, placed so that it is in the middle of what is shown)
  const left = Math.floor(x - 0.5);
  const top = Math.floor(y - 0.5);
  const tiles = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => ({ key: `${dx}-${dy}`, src: `/map/tiles/${ZOOM}/${left + dx}/${top + dy}.png`, dx, dy }));
  const open = `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`;
  return (
    <div className="mb-2 overflow-hidden rounded-2xl bg-surface bg-paper text-ink" data-location>
      <div className="relative h-36 w-64 max-w-full overflow-hidden" role="img" aria-label={t("A map of {place}", { place: label ?? t("the place shared") })}>
        <div className="location-tiles absolute" style={{ left: `calc(50% - ${(x - left) * TILE}px)`, top: `calc(50% - ${(y - top) * TILE}px)`, width: TILE * 2, height: TILE * 2 }}>
          {tiles.map((tile) => (
            // eslint-disable-next-line @next/next/no-img-element -- a map tile served by this site, one of four
            <img key={tile.key} src={tile.src} alt="" width={TILE} height={TILE} loading="lazy" className="absolute max-w-none" style={{ left: tile.dx * TILE, top: tile.dy * TILE }} />
          ))}
        </div>
        <svg viewBox="0 0 24 24" className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-full text-brand drop-shadow" aria-hidden="true" fill="currentColor">
          <path d="M12 23s-7.5-6.6-7.5-12.8a7.5 7.5 0 0 1 15 0C19.5 16.4 12 23 12 23z" />
          <circle cx="12" cy="10" r="2.6" fill="white" />
        </svg>
        <span className="absolute bottom-0 right-0 bg-paper/85 px-1 text-[10px] text-ink-soft">© OpenStreetMap contributors</span>
      </div>
      <p className="px-3 py-2 text-sm">
        <span className="font-semibold">{label ?? "A place"}</span> ·{" "}
        <a href={open} target="_blank" rel="noopener noreferrer" className="link">{t("Open in a map")}</a>
      </p>
    </div>
  );
}
