"use server";

// The next page of a feed, for components/feed/more-posts.tsx: the posts as the page itself shows them
// (components/posts/post-card.tsx), made here on the server for whoever asks, with what they may see and nothing else
// (lib/posts/queries.ts feed). Home's Following and Breaking, and Discover's list. A post already on their screen (one
// moved down a page while they scrolled, as new ones came in at the top) is not shown again.
import { PostList } from "@/components/posts/post-card";
import { storiesAmong } from "@/components/feed/stories-among";
import type { MorePage } from "@/components/feed/more-posts";
import { getViewer } from "@/lib/accounts/session";
import { db } from "@/lib/db";
import { quietFor } from "@/lib/moderation/mutes";
import { PLACE_KINDS } from "@/lib/places/kinds";
import { hideWhoAndWhere } from "@/lib/posts/anonymous";
import { feed, PAGE_SIZE, placePosts, profilePosts, profileReposts, type FeedTab, type PostCard } from "@/lib/posts/queries";
import { taggedPage } from "@/lib/search/discovery";
import { communityPage } from "@/lib/social/communities";
import { savedAmong } from "@/lib/posts/saves";
import { WHY_FEEDS, whyShown, type WhyFeed } from "@/lib/posts/why";
import { serverT } from "@/lib/site/i18n-server";

/** How far a feed goes this way: the page after it is opened by its own address ("More"). */
const LAST_PAGE = 50;

async function morePosts(tab: FeedTab, asked: number, shown: unknown): Promise<MorePage> {
  const page = Math.max(1, Math.min(LAST_PAGE, Math.floor(Number(asked)) || 1));
  const viewer = await getViewer();
  const now = new Date();
  const result = await feed({ tab, viewerId: viewer?.id, page, now });
  const already = new Set(Array.isArray(shown) ? shown.slice(-400).filter((id): id is string => typeof id === "string") : []);
  const posts = result.posts.filter((post) => !already.has(post.id));
  const more = result.hasMore && page < LAST_PAGE;
  if (posts.length === 0) return { list: null, more };
  const saved = await savedAmong(viewer?.id, posts.map((post) => post.id));
  const { between } = await storiesAmong(tab, posts.length, page, now);
  return { list: <PostList posts={posts} now={now} saved={saved} between={between} empty={null} feed={tab} />, more };
}

/** The page asked for, within the pages this way goes. */
const pageOf = (asked: number) => Math.max(1, Math.min(LAST_PAGE, Math.floor(Number(asked)) || 1));

/** What of a page is not on the reader's screen already. */
function notShown(posts: readonly PostCard[], shown: unknown): PostCard[] {
  const already = new Set(Array.isArray(shown) ? shown.slice(-400).filter((id): id is string => typeof id === "string") : []);
  return posts.filter((post) => !already.has(post.id));
}

/** A page of posts as a feed shows them, with what the reader saved among them. */
async function listed(posts: PostCard[], more: boolean, viewerId: string | null | undefined, now: Date): Promise<MorePage> {
  if (posts.length === 0) return { list: null, more };
  const saved = await savedAmong(viewerId, posts.map((post) => post.id));
  return { list: <PostList posts={posts} now={now} saved={saved} empty={null} />, more };
}

/** A profile's next page: their posts, or what they reposted (none of a paused account's, but to its owner). */
export async function moreOfProfile(username: string, tab: string, asked: number, shown: string[]): Promise<MorePage> {
  const page = pageOf(asked);
  const [person, viewer] = await Promise.all([db.user.findUnique({ where: { username }, select: { id: true, pausedAt: true } }), getViewer()]);
  if (!person || (person.pausedAt && viewer?.id !== person.id)) return { list: null, more: false };
  const now = new Date();
  const found = tab === "reposts" ? await profileReposts(person.id, page) : await profilePosts(person.id, page, viewer?.id === person.id);
  const posts = hideWhoAndWhere(notShown(found.slice(0, PAGE_SIZE), shown), viewer?.id, now);
  return listed(posts, found.length > PAGE_SIZE && page < LAST_PAGE, viewer?.id, now);
}

/** A community's next page. */
export async function moreOfCommunity(slug: string, asked: number, shown: string[]): Promise<MorePage> {
  const page = pageOf(asked);
  const viewer = await getViewer();
  const now = new Date();
  const found = await communityPage(slug, viewer?.id ?? null, page, now);
  if (!found) return { list: null, more: false };
  return listed(notShown(found.posts, shown), found.more && page < LAST_PAGE, viewer?.id, now);
}

/** A hashtag's next page. */
export async function moreOfTag(tag: string, asked: number, shown: string[]): Promise<MorePage> {
  const page = pageOf(asked);
  const viewer = await getViewer();
  const found = await taggedPage(tag, viewer?.id, page);
  return listed(notShown(found.posts, shown), found.more && page < LAST_PAGE, viewer?.id, new Date());
}

/** A place's next page, of what it shows (lib/places/kinds.ts). */
export async function moreOfPlace(slug: string, show: string, asked: number, shown: string[]): Promise<MorePage> {
  const page = pageOf(asked);
  const place = await db.location.findUnique({ where: { slug }, select: { id: true } });
  if (!place) return { list: null, more: false };
  const viewer = await getViewer();
  const now = new Date();
  const kind = PLACE_KINDS.find((one) => one.key === show) ?? PLACE_KINDS[0];
  const all = hideWhoAndWhere(await placePosts(place.id, now, await quietFor(viewer?.id)), viewer?.id, now);
  const posts = kind.types ? all.filter((post) => (kind.types as readonly string[]).includes(post.type)) : all;
  return listed(notShown(posts.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), shown), posts.length > (page + 1) * PAGE_SIZE && page < LAST_PAGE, viewer?.id, now);
}

/** Home's next page, of Following or of Breaking. */
export async function moreOfHome(tab: string, page: number, shown: string[]): Promise<MorePage> {
  return morePosts(tab === "following" ? "following" : "breaking", page, shown);
}

/** Why a post is in one of these feeds, for whoever asks from its menu (lib/posts/why.ts): the lines to show. */
export async function whyShownAction(postId: string, feed: string): Promise<string[]> {
  if (typeof postId !== "string" || !(WHY_FEEDS as readonly string[]).includes(feed)) return [];
  const viewer = await getViewer();
  return whyShown(postId, viewer?.id ?? null, feed as WhyFeed, new Date(), await serverT());
}

/** The next page of Discover's list: what is reported around one's own place. */
export async function moreNearby(page: number, shown: string[]): Promise<MorePage> {
  return morePosts("nearby", page, shown);
}
