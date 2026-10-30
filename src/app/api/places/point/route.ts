// Where a place is on the map, by its name: for the phone to work out how far from it something was recorded
// (components/camera/near.ts). Only the place's own point, which the map shows anyone; nothing is sent here about
// where the phone is.
import { db } from "@/lib/db";
import { slugify } from "@/lib/site/text";

export async function GET(request: Request) {
  const name = (new URL(request.url).searchParams.get("name") ?? "").trim();
  const slug = name && name.length <= 80 ? slugify(name) : "";
  const place = slug ? await db.location.findUnique({ where: { slug }, select: { latitude: true, longitude: true } }) : null;
  const known = place?.latitude != null && place.longitude != null;
  return Response.json({ latitude: known ? place.latitude : null, longitude: known ? place.longitude : null }, { headers: { "cache-control": "private, max-age=600" } });
}
