// A place's posts as an RSS feed (lib/site/rss.ts): what its page shows to anyone, the newest first.
import { db } from "@/lib/db";
import { hideWhoAndWhere } from "@/lib/posts/anonymous";
import { placePosts } from "@/lib/posts/queries";
import { rssFeed, rssResponse } from "@/lib/site/rss";

export async function GET(_request: Request, { params }: RouteContext<"/discover/[place]/rss">) {
  const place = await db.location.findUnique({ where: { slug: (await params).place }, select: { id: true, slug: true, name: true } });
  if (!place) return new Response("Not found", { status: 404 });
  const now = new Date();
  const posts = hideWhoAndWhere(await placePosts(place.id, now), null, now).slice(0, 40);
  return rssResponse(rssFeed({ title: place.name, path: `/discover/${place.slug}`, description: `The latest posts from ${place.name}.`, posts }));
}
