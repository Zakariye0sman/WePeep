// Searching the site: people, posts and places. Only what is public: removed posts, email addresses and
// private messages are never searched, and someone who has chosen not to be found by a search for people (Settings,
// "Privacy") is not among the people found. (Their posts are public like anyone's, and are found as posts.)
import { db } from "@/lib/db";
import { hideWhoAndWhere, placeShown } from "@/lib/posts/anonymous";
import { cardSelect, type PostCard } from "@/lib/posts/queries";

export const SEARCH_MAX = 100;

export type SearchResults = {
  query: string;
  events: { id: string; title: string; serious: boolean; updatedAt: Date; place: string | null }[];
  people: { id: string; username: string; displayName: string | null; bio: string | null; avatarId: string | null; verifiedAs: string | null; officialAs: string | null }[];
  posts: PostCard[];
  places: { slug: string; name: string; posts: number }[];
};

/** Someone to mention, as the list while writing shows them. */
export type MentionSuggestion = { username: string; displayName: string | null; avatarId: string | null };

/**
 * The people whose username begins with what is being typed after an "@" (components/posts/mentions.tsx): six at most, the
 * people the writer follows first. Only people who may be found by a search for people (Settings, "Privacy"), never
 * someone blocked either way, and never the writer.
 */
export async function peopleStartingWith(typed: string, viewerId: string): Promise<MentionSuggestion[]> {
  const start = typed.replace(/^@/, "").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 30);
  if (!start) return [];
  const [blocks, follows] = await Promise.all([
    db.block.findMany({ where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] }, select: { blockerId: true, blockedId: true } }),
    db.follow.findMany({ where: { followerId: viewerId, userId: { not: null } }, select: { userId: true } }),
  ]);
  const away = blocks.map((block) => (block.blockerId === viewerId ? block.blockedId : block.blockerId));
  const followed = new Set(follows.map((follow) => follow.userId));
  const found = await db.user.findMany({
    where: { searchable: true, pausedAt: null, username: { startsWith: start, mode: "insensitive" as const }, id: { notIn: [viewerId, ...away] } },
    orderBy: { username: "asc" },
    take: 20,
    select: { id: true, username: true, displayName: true, avatarId: true },
  });
  return found
    .filter((person) => person.username)
    .sort((a, b) => Number(followed.has(b.id)) - Number(followed.has(a.id)))
    .slice(0, 6)
    .map((person) => ({ username: person.username!, displayName: person.displayName, avatarId: person.avatarId }));
}

/** What a search looks among (the search page's filters). */
export const SEARCH_KINDS = ["all", "posts", "people", "places", "events"] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];
/** How far back posts are looked for. */
export const SEARCH_WHEN = { any: null, day: 1, week: 7, month: 31 } as const;
export type SearchWhen = keyof typeof SEARCH_WHEN;

/**
 * Everything public that has every word asked for. Posts: the better evidenced first, then the newer. `from`: one
 * person's posts alone, by their username (X's "from:", the search on a profile), never the ones they posted as an
 * anonymous source.
 */
export async function search(raw: string, filters: { kind?: SearchKind; when?: SearchWhen; from?: string | null } = {}): Promise<SearchResults> {
  const query = raw.replace(/\s+/g, " ").trim().slice(0, SEARCH_MAX);
  const words = query.split(" ").filter((word) => word.length > 0).slice(0, 8);
  if (words.length === 0) return { query, people: [], posts: [], places: [], events: [] };
  const from = filters.from?.replace(/^@/, "") || null;
  const kind = from ? "posts" : (filters.kind ?? "all");
  const days = SEARCH_WHEN[filters.when ?? "any"];
  const nothing = Promise.resolve([]);
  const handle = query.replace(/^@/, "").toLowerCase();

  const [people, posts, places, events] = await Promise.all([
    kind !== "all" && kind !== "people" ? nothing : db.user.findMany({
      where: { username: { not: null }, searchable: true, pausedAt: null, OR: [{ username: { contains: handle, mode: "insensitive" as const } }, ...words.map((word) => ({ displayName: { contains: word, mode: "insensitive" as const } }))] },
      orderBy: { createdAt: "asc" },
      take: 10,
      select: { id: true, username: true, displayName: true, bio: true, avatarId: true, verifiedAs: true, officialAs: true },
    }),
    kind !== "all" && kind !== "posts" ? nothing : db.post.findMany({
      where: { removedAt: null, ...(from ? { anonymous: false, author: { username: { equals: from, mode: "insensitive" as const } } } : {}), ...(days ? { createdAt: { gt: new Date(Date.now() - days * 86_400_000) } } : {}), AND: words.map((word) => ({ OR: [{ headline: { contains: word, mode: "insensitive" as const } }, { body: { contains: word, mode: "insensitive" as const } }] })) },
      orderBy: [{ visibilityScore: "desc" }, { createdAt: "desc" }],
      take: 30,
      select: cardSelect,
    }),
    kind !== "all" && kind !== "places" ? nothing : db.location.findMany({
      where: { AND: words.map((word) => ({ name: { contains: word, mode: "insensitive" as const } })) },
      take: 10,
      select: { slug: true, name: true, _count: { select: { posts: { where: { removedAt: null, parentId: null, ...placeShown() } } } } },
    }),
    // (events, by their titles: lib/events)
    kind !== "all" && kind !== "events" ? nothing : db.incident.findMany({
      where: { mergedIntoId: null, AND: words.map((word) => ({ title: { contains: word, mode: "insensitive" as const } })) },
      orderBy: { updatedAt: "desc" },
      take: 10,
      select: { id: true, title: true, serious: true, updatedAt: true, location: { select: { name: true } } },
    }),
  ]);
  return {
    query,
    people: people.map((person) => ({ id: person.id, username: person.username!, displayName: person.displayName, bio: person.bio, avatarId: person.avatarId, verifiedAs: person.verifiedAs, officialAs: person.officialAs })),
    // (an anonymous post shows nobody in particular, and a place still held back is not said: lib/posts/anonymous.ts)
    posts: hideWhoAndWhere(posts, null),
    places: places.map((place) => ({ slug: place.slug, name: place.name, posts: place._count.posts })),
    events: events.map((event) => ({ id: event.id, title: event.title, serious: event.serious, updatedAt: event.updatedAt, place: event.location?.name ?? null })),
  };
}
