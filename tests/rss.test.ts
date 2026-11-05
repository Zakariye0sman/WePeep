// RSS for places and tags (lib/site/rss.ts; the owner, 5 November 2026): a feed says each post's label, names nobody for
// an anonymous post, and escapes what it carries. No database: the feed is made from posts as the pages have them.
import { describe, expect, it } from "vitest";

import { rssFeed } from "@/lib/site/rss";
import type { PostCard } from "@/lib/posts/queries";

const post = (parts: Partial<PostCard>) => ({ id: "p1", headline: "Bridge closed", body: "The bridge is closed <until> spring & beyond.", createdAt: new Date("2026-11-05T09:00:00Z"), status: "UNVERIFIED", anonymous: false, author: { username: "ana", displayName: "Ana" }, ...parts }) as unknown as PostCard;

describe("a feed", () => {
  it("is RSS, with each post's label, link and author, and its words escaped", () => {
    const feed = rssFeed({ title: "#flood", path: "/tag/flood", description: "Posts tagged #flood.", posts: [post({})] });
    expect(feed).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<rss version="2.0"/);
    expect(feed).toContain("<title>Bridge closed</title>");
    expect(feed).toContain("/post/p1</link>");
    expect(feed).toContain("<dc:creator>Ana</dc:creator>");
    expect(feed).toContain("Unverified.");
    expect(feed).toContain("&lt;until&gt; spring &amp; beyond");
    expect(feed).not.toContain("<until>");
  });

  it("names nobody for an anonymous post", () => {
    const feed = rssFeed({ title: "Kelso", path: "/discover/kelso", description: "From Kelso.", posts: [post({ anonymous: true, author: null as never })] });
    expect(feed).toContain("<dc:creator>Anonymous source</dc:creator>");
    expect(feed).not.toContain("Ana");
  });
});
