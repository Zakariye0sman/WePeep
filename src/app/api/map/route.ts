// The Discover map, for one view of it (lib/places/map-view.ts): the marks, grouped for the zoom it is at, the events,
// how many posts are in view, and the list under the map, for the time and the layers chosen. The same for everyone:
// nothing about the reader is asked or kept. A map being moved about asks often, so a connection may ask `mapView`
// times an hour (lib/moderation/limits.ts).
//
//   /api/map?w=&s=&e=&n=&z=&time=day&layers=reports,issues&unverified=hide    (a box and a zoom)
//   /api/map?event=<id>&z=                                                   (an event's map: its reports alone)
//   ...&all=1                                                                (every post in view besides: a replay)
import { addressKey, allowed } from "@/lib/moderation/limits";
import { ALL_LAYERS, DEFAULT_TIME, isMapTime, MAP_LAYERS, type MapLayer } from "@/lib/places/map-layers";
import { mapView, readBox } from "@/lib/places/map-view";

export const dynamic = "force-dynamic";

const WORLD = { west: -180, south: -85, east: 180, north: 85 };
const isLayer = (value: string): value is MapLayer => MAP_LAYERS.some((layer) => layer.id === value);

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const eventId = query.get("event")?.trim().slice(0, 40) || null;
  const box = readBox(query.get("w"), query.get("s"), query.get("e"), query.get("n"));
  const zoom = Number(query.get("z"));
  if ((!box && !eventId) || !Number.isFinite(zoom) || zoom < 0 || zoom > 24) return Response.json({ error: "That is not a view of the map." }, { status: 400 });
  if (!allowed("mapView", addressKey(request.headers) ?? "someone")) return Response.json({ error: "The map has been asked for a great many times from here in the last hour. Please try again later." }, { status: 429 });
  const time = query.get("time");
  const asked = query.get("layers");
  const view = await mapView({
    box: box ?? WORLD,
    zoom,
    time: isMapTime(time) ? time : DEFAULT_TIME,
    layers: asked === null ? ALL_LAYERS : asked.split(",").filter(isLayer),
    hideUnverified: query.get("unverified") === "hide",
    eventId,
    all: query.get("all") === "1",
  });
  return Response.json(view, { headers: { "Cache-Control": "public, max-age=30" } });
}
