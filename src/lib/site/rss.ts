// RSS (the owner, 5 November 2026: "RSS feeds for places and tags; journalists live on RSS"): the latest posts of a tag
// or a place as a feed a reader app or a newsroom's tools can follow. Only what the page shows to anyone: an anonymous
// post's author is nobody in particular (lib/posts/anonymous.ts), and no post's exact spot is given. Each item says its
// label, so that a feed never passes a report off as more than it is.
import type { PostCard } from "@/lib/posts/queries";
import { STATUS_WORDS } from "@/lib/posts/labels";
import { APP_NAME } from "@/lib/site/app";
import { excerpt } from "@/lib/site/format";
import { siteBase } from "@/lib/site/share";

const xml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The feed: `path` is the page it is the feed of (on this site), `posts` the newest first. */
export function rssFeed({ title, path, description, posts }: { title: string; path: string; description: string; posts: PostCard[] }): string {
  const base = siteBase();
  const page = new URL(path, base).toString();
  const items = posts.map((post) => {
    const link = new URL(`/post/${post.id}`, base).toString();
    const by = post.anonymous || !post.author ? "Anonymous source" : post.author.displayName || `@${post.author.username}`;
    const said = `${STATUS_WORDS[post.status]}. ${excerpt(post.body, 400)}`;
    return [
      "    <item>",
      `      <title>${xml(post.headline || excerpt(post.body, 90))}</title>`,
      `      <link>${xml(link)}</link>`,
      `      <guid isPermaLink="true">${xml(link)}</guid>`,
      `      <pubDate>${post.createdAt.toUTCString()}</pubDate>`,
      `      <dc:creator>${xml(by)}</dc:creator>`,
      `      <description>${xml(said)}</description>`,
      "    </item>",
    ].join("\n");
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${xml(`${title} · ${APP_NAME}`)}</title>`,
    `    <link>${xml(page)}</link>`,
    `    <atom:link href="${xml(new URL(`${path}/rss`, base).toString())}" rel="self" type="application/rss+xml" />`,
    `    <description>${xml(description)}</description>`,
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}

/** The answer a feed is sent as: cached for a few minutes, as readers ask often. */
export function rssResponse(body: string): Response {
  return new Response(body, { headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, max-age=300" } });
}
