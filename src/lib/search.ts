// Searching the site: people, posts, places and topics. Only what is public: removed posts, email addresses and
// private messages are never searched.
import { db } from "@/lib/db";
import type { PostCard } from "@/lib/posts/queries";

export const SEARCH_MAX = 100;

export type SearchResults = {
  query: string;
  people: { id: string; username: string; displayName: string | null; bio: string | null }[];
  posts: PostCard[];
  places: { slug: string; name: string; posts: number }[];
  topics: { slug: string; name: string; posts: number }[];
};

const cardSelect = {
  id: true,
  type: true,
  headline: true,
  body: true,
  createdAt: true,
  eventAt: true,
  visibilityScore: true,
  author: { select: { username: true, displayName: true } },
  location: { select: { slug: true, name: true } },
  topic: { select: { slug: true, name: true } },
  claims: { select: { status: true } },
  media: { select: { id: true, kind: true, altText: true, width: true, height: true }, where: { status: "READY" as const }, orderBy: { createdAt: "asc" as const }, take: 1 },
  _count: { select: { replies: { where: { removedAt: null } }, votes: { where: { kind: "LIKE" as const } } } },
};

/** Everything public that has every word asked for. Posts: the better evidenced first, then the newer. */
export async function search(raw: string): Promise<SearchResults> {
  const query = raw.replace(/\s+/g, " ").trim().slice(0, SEARCH_MAX);
  const words = query.split(" ").filter((word) => word.length > 0).slice(0, 8);
  if (words.length === 0) return { query, people: [], posts: [], places: [], topics: [] };
  const handle = query.replace(/^@/, "").toLowerCase();

  const [people, posts, places, topics] = await Promise.all([
    db.user.findMany({
      where: { username: { not: null }, OR: [{ username: { contains: handle } }, ...words.map((word) => ({ displayName: { contains: word } }))] },
      orderBy: { createdAt: "asc" },
      take: 10,
      select: { id: true, username: true, displayName: true, bio: true },
    }),
    db.post.findMany({
      where: { removedAt: null, AND: words.map((word) => ({ OR: [{ headline: { contains: word } }, { body: { contains: word } }] })) },
      orderBy: [{ visibilityScore: "desc" }, { createdAt: "desc" }],
      take: 30,
      select: cardSelect,
    }),
    db.location.findMany({
      where: { AND: words.map((word) => ({ name: { contains: word } })) },
      take: 10,
      select: { slug: true, name: true, _count: { select: { posts: { where: { removedAt: null, parentId: null } } } } },
    }),
    db.topic.findMany({
      where: { AND: words.map((word) => ({ name: { contains: word } })) },
      take: 10,
      select: { slug: true, name: true, _count: { select: { posts: { where: { removedAt: null, parentId: null } } } } },
    }),
  ]);
  return {
    query,
    people: people.map((person) => ({ id: person.id, username: person.username!, displayName: person.displayName, bio: person.bio })),
    posts,
    places: places.map((place) => ({ slug: place.slug, name: place.name, posts: place._count.posts })),
    topics: topics.map((topic) => ({ slug: topic.slug, name: topic.name, posts: topic._count.posts })),
  };
}
