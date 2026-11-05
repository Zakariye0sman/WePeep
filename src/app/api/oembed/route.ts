// oEmbed (oembed.com), for a newsroom's publishing tools: given a post's link, the frame that shows it on their site
// (lib/site/embed.ts), with its title and who reported it. A post's page names this address for them to find
// (generateMetadata, app/post/[id]/page.tsx). Only JSON, and only a link to a post of this site.
import { db } from "@/lib/db";
import { ANONYMOUS_NAME } from "@/lib/posts/anonymous";
import { APP_NAME } from "@/lib/site/app";
import { embedCode, embedSize } from "@/lib/site/embed";
import { excerpt } from "@/lib/site/format";
import { siteBase } from "@/lib/site/share";

const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": status === 200 ? "public, max-age=300" : "no-store" } });

/** The post a link is to, if it is a link to a post of this site: /post/<id>. */
function postOf(link: string | null): string | null {
  if (!link) return null;
  try {
    const url = new URL(link);
    const site = siteBase().host;
    if (url.host !== site && url.host !== `www.${site}`) return null;
    return /^\/post\/([A-Za-z0-9_-]{1,40})\/?$/.exec(url.pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const asked = new URL(request.url).searchParams;
  // (the spec: a format that is not offered is "501 Not Implemented")
  if ((asked.get("format") ?? "json") !== "json") return answer({ error: "Only JSON." }, 501);
  const id = postOf(asked.get("url"));
  const post = id
    ? await db.post.findUnique({
        where: { id },
        select: { id: true, headline: true, body: true, sensitive: true, anonymous: true, removedAt: true, parentId: true, author: { select: { username: true, displayName: true } }, media: { where: { status: "READY" }, orderBy: { createdAt: "asc" }, take: 10, select: { kind: true } } },
      })
    : null;
  if (!post || post.removedAt || post.parentId) return answer({ error: "There is no post to show at that link." }, 404);
  const width = Number(asked.get("maxwidth")) || undefined;
  const base = siteBase();
  // (an anonymous post's author is nobody in particular, with no profile to link to: lib/posts/anonymous.ts)
  const author = post.anonymous ? { author_name: ANONYMOUS_NAME } : { author_name: post.author.displayName || (post.author.username ? `@${post.author.username}` : "A reporter"), ...(post.author.username ? { author_url: new URL(`/u/${post.author.username}`, base).toString() } : {}) };
  return answer({
    version: "1.0",
    type: "rich",
    provider_name: APP_NAME,
    provider_url: base.toString(),
    title: post.headline || excerpt(post.body, 90),
    ...author,
    html: embedCode(post, width),
    ...embedSize(post, width),
    cache_age: 300,
  });
}
