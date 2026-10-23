// A person's own place: the town, city or neighbourhood that Local shows first, named on their profile. Chosen
// when they join (step 2 of /welcome) or later. Only the place's name is kept: never a position.
import { db } from "@/lib/db";
import { slugify } from "@/lib/site/text";

export const PLACE_NAME_MAX = 80;

/** Makes the named place this person's own (creating it if it is new). An empty name clears it. */
export async function setHomePlace(userId: string, rawName: string): Promise<{ slug: string; name: string } | null> {
  const name = rawName.replace(/\s+/g, " ").trim().slice(0, PLACE_NAME_MAX);
  const slug = slugify(name);
  const place = slug ? await db.location.upsert({ where: { slug }, update: {}, create: { slug, name }, select: { id: true, slug: true, name: true } }) : null;
  await db.user.update({ where: { id: userId }, data: { homeLocationId: place?.id ?? null } });
  return place ? { slug: place.slug, name: place.name } : null;
}

/** Names of places people have already reported from or chosen, for the suggestions under a place field. */
export async function knownPlaceNames(limit = 200): Promise<string[]> {
  return (await db.location.findMany({ orderBy: { name: "asc" }, take: limit, select: { name: true } })).map((place) => place.name);
}
