// A tag's posts as an RSS feed (lib/site/rss.ts): what its page shows to anyone, the newest first.
import { postsTagged } from "@/lib/search/discovery";
import { tagOfAddress } from "@/lib/posts/tags";
import { rssFeed, rssResponse } from "@/lib/site/rss";

export async function GET(_request: Request, { params }: RouteContext<"/tag/[tag]/rss">) {
  // (a tag as its page takes one: letters, numbers and _, 2 to 40 of them, not only numbers)
  const tag = tagOfAddress((await params).tag);
  if (!tag) return new Response("Not found", { status: 404 });
  const posts = await postsTagged(tag, null);
  return rssResponse(rssFeed({ title: `#${tag}`, path: `/tag/${encodeURIComponent(tag)}`, description: `The latest posts tagged #${tag}.`, posts }));
}
