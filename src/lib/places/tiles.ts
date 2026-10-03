// Map tiles from OpenStreetMap, fetched by this server for its readers (see app/map/tiles). Only real tile addresses
// are asked for (whole numbers, within the map's zoom levels), a few at a time, and recent ones are kept in memory.
const TILE_URL = (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
const USER_AGENT = "Prosophic/1.0 (+https://prosophic.com; contact@prosophic.com)";
export const MAX_ZOOM = 18;
const KEPT = 600;
const AT_ONCE = 4;
const TIMEOUT_MS = 10_000;

export type TileFetcher = (url: string) => Promise<Buffer | null>;

const defaultFetch: TileFetcher = async (url) => {
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "image/png" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok || !/^image\/png/i.test(response.headers.get("content-type") ?? "")) return null;
  return Buffer.from(await response.arrayBuffer());
};

/** A tile's numbers, checked: whole numbers, a zoom level the map has, and x and y within that level. Null otherwise. */
export function tileNumbers(z: string, x: string, y: string): { z: number; x: number; y: number } | null {
  if (![z, x, y].every((part) => /^\d{1,7}$/.test(part))) return null;
  const [zoom, column, row] = [Number(z), Number(x), Number(y)];
  const size = 2 ** zoom;
  if (zoom > MAX_ZOOM || column >= size || row >= size) return null;
  return { z: zoom, x: column, y: row };
}

export class MapTiles {
  private readonly kept = new Map<string, Buffer>();
  private readonly inflight = new Map<string, Promise<Buffer | null>>();
  private running = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(private readonly fetchTile: TileFetcher = defaultFetch) {}

  async get(z: string, x: string, y: string): Promise<Buffer | null> {
    const numbers = tileNumbers(z, x, y);
    if (!numbers) return null;
    const key = `${numbers.z}/${numbers.x}/${numbers.y}`;
    const have = this.kept.get(key);
    if (have) {
      this.kept.delete(key);
      this.kept.set(key, have);
      return have;
    }
    const running = this.inflight.get(key);
    if (running) return running;
    const work = this.load(key, TILE_URL(numbers.z, numbers.x, numbers.y)).finally(() => this.inflight.delete(key));
    this.inflight.set(key, work);
    return work;
  }

  private async load(key: string, url: string): Promise<Buffer | null> {
    if (this.running >= AT_ONCE) await new Promise<void>((resolve) => this.waiting.push(resolve));
    else this.running += 1;
    try {
      const tile = await this.fetchTile(url);
      if (tile) {
        this.kept.set(key, tile);
        while (this.kept.size > KEPT) this.kept.delete(this.kept.keys().next().value!);
      }
      return tile;
    } catch {
      return null;
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.running -= 1;
    }
  }
}

const holder = globalThis as unknown as { prosophicMapTiles?: MapTiles };

export function mapTiles(): MapTiles {
  holder.prosophicMapTiles ??= new MapTiles();
  return holder.prosophicMapTiles;
}
