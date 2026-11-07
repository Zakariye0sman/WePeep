// Finding things (the owner's list, 15 October 2026: "A trending or explore page", "Hashtags", "Suggested accounts"):
// the posts with a hashtag, what is being reported now, and people to follow.
//
// Nothing here is weighed by likes, views or followers: "reach is earned by evidence". What is reported now is counted
// in the people reporting it (one person posting the same tag ten times is one), over the last two days; the people
// suggested are those near the reader who report, and those whose claims stand up, never the most followed.
import { db } from "@/lib/db";
import { hideWhoAndWhere, placeShown } from "@/lib/posts/anonymous";
import { quietFor, quietWhere } from "@/lib/moderation/mutes";
import { cardSelect, type PostCard, PAGE_SIZE } from "@/lib/posts/queries";
import { hashtagsIn, normalTag } from "@/lib/posts/tags";

const live = { parentId: null, removedAt: null } as const;

/** Posts with a hashtag, newest first (what the reader muted stays out). */
/** A page of a tag's posts (PAGE_SIZE, the newest first), and whether there are more: its page, and the pages after it. */
export async function taggedPage(raw: string, viewerId: string | null | undefined, page = 0): Promise<{ posts: PostCard[]; more: boolean }> {
  const all = await postsTagged(raw, viewerId, 300);
  return { posts: all.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), more: all.length > (page + 1) * PAGE_SIZE };
}

export async function postsTagged(raw: string, viewerId: string | null | undefined, limit = 40): Promise<PostCard[]> {
  const tag = normalTag(raw);
  const quiet = await quietFor(viewerId);
  // (asked of the database broadly, "#flood" anywhere in the words, then each post checked for the tag itself, so that
  // "#flooding" is not "#flood")
  const candidates = await db.post.findMany({
    where: { AND: [live, quietWhere(quiet), { OR: [{ body: { contains: `#${tag}`, mode: "insensitive" } }, { headline: { contains: `#${tag}`, mode: "insensitive" } }] }] },
    orderBy: { createdAt: "desc" },
    take: 300,
    select: cardSelect,
  });
  // (anyone may read a tag: an anonymous post says nobody's name, and a place held back is not said: lib/posts/anonymous.ts)
  return hideWhoAndWhere(candidates.filter((post) => hashtagsIn(`${post.headline ?? ""} ${post.body}`).includes(tag)).slice(0, limit), viewerId);
}

/** How far back "now" reaches, and how many people must be reporting something for it to be named. */
export const TRENDING_HOURS = 48;
export const TRENDING_PEOPLE = 2;

export type Trending = { tags: { tag: string; people: number; posts: number }[]; places: { slug: string; name: string; people: number; posts: number }[] };

/** What is being reported now: hashtags and places, by how many different people reported them in the last two days. */
export async function trendingNow(now = new Date(), limit = 8): Promise<Trending> {
  const recent = await db.post.findMany({
    // (a report whose place is still held back does not make its place trend: lib/posts/anonymous.ts)
    where: { ...live, createdAt: { gt: new Date(now.getTime() - TRENDING_HOURS * 3_600_000) }, ...placeShown(now) },
    select: { authorId: true, headline: true, body: true, location: { select: { slug: true, name: true } } },
    take: 2000,
  });
  const tags = new Map<string, { people: Set<string>; posts: number }>();
  const places = new Map<string, { name: string; people: Set<string>; posts: number }>();
  for (const post of recent) {
    for (const tag of hashtagsIn(`${post.headline ?? ""} ${post.body}`)) {
      const seen = tags.get(tag) ?? { people: new Set<string>(), posts: 0 };
      seen.people.add(post.authorId);
      seen.posts += 1;
      tags.set(tag, seen);
    }
    if (post.location) {
      const seen = places.get(post.location.slug) ?? { name: post.location.name, people: new Set<string>(), posts: 0 };
      seen.people.add(post.authorId);
      seen.posts += 1;
      places.set(post.location.slug, seen);
    }
  }
  const ranked = <T extends { people: number; posts: number }>(rows: T[]) => rows.filter((row) => row.people >= TRENDING_PEOPLE).sort((a, b) => b.people - a.people || b.posts - a.posts).slice(0, limit);
  return {
    tags: ranked([...tags].map(([tag, seen]) => ({ tag, people: seen.people.size, posts: seen.posts }))),
    places: ranked([...places].map(([slug, seen]) => ({ slug, name: seen.name, people: seen.people.size, posts: seen.posts }))),
  };
}

export type Suggestion = { id: string; username: string; displayName: string | null; avatarId: string | null; bio: string | null; near: boolean };

/**
 * People the reader might follow: who reports from the reader's own place first, then those whose claims stand up best
 * (their posts' evidence), then who reported most recently. Only people who may be found by a search, never someone
 * the reader follows, muted or blocked, or who blocked them.
 */
export async function peopleToFollow(viewerId: string, limit = 5): Promise<Suggestion[]> {
  const [me, follows, blocks, mutes] = await Promise.all([
    db.user.findUnique({ where: { id: viewerId }, select: { homeLocationId: true } }),
    db.follow.findMany({ where: { followerId: viewerId, userId: { not: null } }, select: { userId: true } }),
    db.block.findMany({ where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] }, select: { blockerId: true, blockedId: true } }),
    db.mute.findMany({ where: { muterId: viewerId }, select: { mutedId: true } }),
  ]);
  const away = new Set<string>([viewerId, ...follows.map((follow) => follow.userId as string), ...blocks.map((block) => (block.blockerId === viewerId ? block.blockedId : block.blockerId)), ...mutes.map((mute) => mute.mutedId)]);
  const since = new Date(Date.now() - 60 * 86_400_000);
  const reporters = await db.post.groupBy({
    by: ["authorId"],
    // (never on the strength of anonymous posts: suggesting their author would say whose they were)
    where: { ...live, anonymous: false, createdAt: { gt: since }, authorId: { notIn: [...away] } },
    _max: { visibilityScore: true, createdAt: true },
    _count: { _all: true },
  });
  if (reporters.length === 0) return [];
  const near = new Set(
    me?.homeLocationId
      ? (await db.post.findMany({ where: { ...live, anonymous: false, locationId: me.homeLocationId, createdAt: { gt: since }, authorId: { in: reporters.map((row) => row.authorId) } }, select: { authorId: true }, distinct: ["authorId"] })).map((row) => row.authorId)
      : [],
  );
  const order = reporters
    .map((row) => ({ id: row.authorId, near: near.has(row.authorId), evidence: row._max.visibilityScore ?? 0, latest: row._max.createdAt?.getTime() ?? 0 }))
    .sort((a, b) => Number(b.near) - Number(a.near) || b.evidence - a.evidence || b.latest - a.latest);
  const people = await db.user.findMany({
    where: { id: { in: order.map((row) => row.id) }, searchable: true, pausedAt: null, username: { not: null } },
    select: { id: true, username: true, displayName: true, avatarId: true, bio: true },
  });
  const byId = new Map(people.map((person) => [person.id, person]));
  return order
    .map((row) => byId.get(row.id) && { ...byId.get(row.id)!, username: byId.get(row.id)!.username as string, near: row.near })
    .filter((person): person is Suggestion => Boolean(person))
    .slice(0, limit);
}
