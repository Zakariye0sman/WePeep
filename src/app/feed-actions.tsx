"use server";

// The next page of a feed, for components/feed/more-posts.tsx: the posts as the page itself shows them
// (components/posts/post-card.tsx), made here on the server for whoever asks, with what they may see and nothing else
// (lib/posts/queries.ts feed). Home's Following and Breaking, and Discover's list. A post already on their screen (one
// moved down a page while they scrolled, as new ones came in at the top) is not shown again.
import { PostList } from "@/components/posts/post-card";
import { storiesAmong } from "@/components/feed/stories-among";
import type { MorePage } from "@/components/feed/more-posts";
import { getViewer } from "@/lib/accounts/session";
import { feed, type FeedTab } from "@/lib/posts/queries";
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
