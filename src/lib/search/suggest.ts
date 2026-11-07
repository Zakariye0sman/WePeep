// What Search suggests while someone types (the owner, 5 November 2026: "Search suggestions while typing", as every
// platform has): people whose username or name starts with it, places whose name does, and, for "#...", the tag. Only
// what Search itself would find: never someone who keeps out of the search for people, a paused account, or someone
// blocked either way.
import { db } from "@/lib/db";
import { tagOfAddress } from "@/lib/posts/tags";

export type Suggestions = {
  people: { username: string; displayName: string | null; avatarId: string | null }[];
  /** (with where it is, for the map's own search to go there: components/maps/map-search.tsx) */
  places: { slug: string; name: string; latitude: number | null; longitude: number | null }[];
  tag: string | null;
};

const NONE: Suggestions = { people: [], places: [], tag: null };

/** What to suggest for what has been typed so far (two letters at least), for this reader, if signed in. */
export async function suggestionsFor(typed: string, viewerId: string | null): Promise<Suggestions> {
  const said = typed.replace(/\s+/g, " ").trim().slice(0, 60);
  if (said.length < 2) return NONE;
  if (said.startsWith("#")) return { ...NONE, tag: tagOfAddress(said.slice(1)) };
  const handle = said.replace(/^@/, "").toLowerCase();
  const away = viewerId
    ? (await db.block.findMany({ where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] }, select: { blockerId: true, blockedId: true } })).map((block) => (block.blockerId === viewerId ? block.blockedId : block.blockerId))
    : [];
  const [people, places] = await Promise.all([
    db.user.findMany({
      where: { searchable: true, pausedAt: null, username: { not: null }, id: { notIn: [...(viewerId ? [viewerId] : []), ...away] }, OR: [{ username: { startsWith: handle, mode: "insensitive" } }, { displayName: { startsWith: said, mode: "insensitive" } }] },
      orderBy: { username: "asc" },
      take: 5,
      select: { username: true, displayName: true, avatarId: true },
    }),
    said.startsWith("@") ? Promise.resolve([]) : db.location.findMany({ where: { name: { startsWith: said, mode: "insensitive" } }, orderBy: { name: "asc" }, take: 3, select: { slug: true, name: true, latitude: true, longitude: true } }),
  ]);
  return { people: people.map((person) => ({ ...person, username: person.username! })), places, tag: null };
}
