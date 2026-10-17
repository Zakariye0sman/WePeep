// Searching the site: people, posts and places. Only what is public: removed posts, email addresses and
// private messages are never searched, and someone who has chosen not to be found by a search for people (Settings,
// "Privacy") is not among the people found. (Their posts are public like anyone's, and are found as posts.)
import { db } from "@/lib/db";
import type { PostCard } from "@/lib/posts/queries";

export const SEARCH_MAX = 100;

export type SearchResults = {
  query: string;
  people: { id: string; username: string; displayName: string | null; bio: string | null; avatarId: string | null }[];
  posts: PostCard[];
  places: { slug: string; name: string; posts: number }[];
};

const cardSelect = {
  id: true,
  type: true,
  clip: true,
  parentId: true,
  headline: true,
  body: true,
  language: true,
  createdAt: true,
  eventAt: true,
  visibilityScore: true,
  links: { select: { url: true }, orderBy: { id: "asc" as const }, take: 1 },
  author: { select: { id: true, username: true, displayName: true, avatarId: true } },
  location: { select: { slug: true, name: true } },
  claims: { select: { status: true } },
  media: { select: { id: true, kind: true, altText: true, width: true, height: true, edits: true }, where: { status: "READY" as const }, orderBy: { createdAt: "asc" as const }, take: 10 },
  poll: { select: { id: true, closesAt: true, options: { orderBy: { position: "asc" as const }, select: { id: true, text: true, _count: { select: { votes: true } } } } } },
  sensitive: true,
  event: { select: { id: true, startsAt: true, endsAt: true, place: true } },
  quoted: true,
  quoteOf: { select: { id: true, headline: true, body: true, removedAt: true, clip: true, createdAt: true, author: { select: { id: true, username: true, displayName: true, avatarId: true } }, media: { where: { status: "READY" as const }, orderBy: { createdAt: "asc" as const }, take: 1, select: { id: true, kind: true, altText: true } } } },
  _count: { select: { replies: { where: { removedAt: null } }, votes: { where: { kind: "LIKE" as const } } } },
};

/** Someone to mention, as the list while writing shows them. */
export type MentionSuggestion = { username: string; displayName: string | null; avatarId: string | null };

/**
 * The people whose username begins with what is being typed after an "@" (components/mentions.tsx): six at most, the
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
    where: { searchable: true, username: { startsWith: start }, id: { notIn: [viewerId, ...away] } },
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
export const SEARCH_KINDS = ["all", "posts", "people", "places"] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];
/** How far back posts are looked for. */
export const SEARCH_WHEN = { any: null, day: 1, week: 7, month: 31 } as const;
export type SearchWhen = keyof typeof SEARCH_WHEN;

/** Everything public that has every word asked for. Posts: the better evidenced first, then the newer. */
export async function search(raw: string, filters: { kind?: SearchKind; when?: SearchWhen } = {}): Promise<SearchResults> {
  const query = raw.replace(/\s+/g, " ").trim().slice(0, SEARCH_MAX);
  const words = query.split(" ").filter((word) => word.length > 0).slice(0, 8);
  if (words.length === 0) return { query, people: [], posts: [], places: [] };
  const kind = filters.kind ?? "all";
  const days = SEARCH_WHEN[filters.when ?? "any"];
  const nothing = Promise.resolve([]);
  const handle = query.replace(/^@/, "").toLowerCase();

  const [people, posts, places] = await Promise.all([
    kind !== "all" && kind !== "people" ? nothing : db.user.findMany({
      where: { username: { not: null }, searchable: true, OR: [{ username: { contains: handle } }, ...words.map((word) => ({ displayName: { contains: word } }))] },
      orderBy: { createdAt: "asc" },
      take: 10,
      select: { id: true, username: true, displayName: true, bio: true, avatarId: true },
    }),
    kind !== "all" && kind !== "posts" ? nothing : db.post.findMany({
      where: { removedAt: null, ...(days ? { createdAt: { gt: new Date(Date.now() - days * 86_400_000) } } : {}), AND: words.map((word) => ({ OR: [{ headline: { contains: word } }, { body: { contains: word } }] })) },
      orderBy: [{ visibilityScore: "desc" }, { createdAt: "desc" }],
      take: 30,
      select: cardSelect,
    }),
    kind !== "all" && kind !== "places" ? nothing : db.location.findMany({
      where: { AND: words.map((word) => ({ name: { contains: word } })) },
      take: 10,
      select: { slug: true, name: true, _count: { select: { posts: { where: { removedAt: null, parentId: null } } } } },
    }),
  ]);
  return {
    query,
    people: people.map((person) => ({ id: person.id, username: person.username!, displayName: person.displayName, bio: person.bio, avatarId: person.avatarId })),
    posts,
    places: places.map((place) => ({ slug: place.slug, name: place.name, posts: place._count.posts })),
  };
}
