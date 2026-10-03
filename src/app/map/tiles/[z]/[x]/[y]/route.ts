// Map pictures (tiles), from OpenStreetMap, served from this site. A reader's browser is never sent to the map
// provider: this server asks for the tile (naming itself, as OpenStreetMap's rules require), keeps recent ones in
// memory, and passes them on. Tiles are kept by browsers for a week, as the rules also ask.
import { mapTiles } from "@/lib/places/tiles";

export async function GET(_request: Request, context: RouteContext<"/map/tiles/[z]/[x]/[y]">) {
  const { z, x, y } = await context.params;
  const tile = await mapTiles().get(z, x, y.replace(/\.png$/, ""));
  if (!tile) return new Response("Not found", { status: 404, headers: { "Cache-Control": "public, max-age=300" } });
  return new Response(new Uint8Array(tile), {
    headers: { "Content-Type": "image/png", "Content-Length": String(tile.length), "Cache-Control": "public, max-age=604800", "X-Content-Type-Options": "nosniff" },
  });
}
