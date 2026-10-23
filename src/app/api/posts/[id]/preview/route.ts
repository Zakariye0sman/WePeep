// The card for the link a post gives (lib/posts/link-previews.ts): what the page says of itself, read by this server the first
// time it is asked for and kept. Anyone may ask, as anyone may read the post; how many pages are read for one person (or,
// before sign-in, one connection) in an hour is limited.
import { db } from "@/lib/db";
import { linkOf } from "@/lib/posts/link-rules";
import { cardFrom, previewOf } from "@/lib/posts/link-previews";
import { addressKey, LimitError } from "@/lib/moderation/limits";
import { getViewer } from "@/lib/accounts/session";
import { siteBase } from "@/lib/site/share";

export async function GET(request: Request, { params }: RouteContext<"/api/posts/[id]/preview">) {
  const headers = { "Cache-Control": "no-store" };
  const post = await db.post.findUnique({ where: { id: (await params).id }, select: { body: true, removedAt: true, links: { select: { url: true }, orderBy: { id: "asc" }, take: 1 } } });
  const url = post && !post.removedAt ? linkOf(post, siteBase().host) : null;
  if (!url) return Response.json({ error: "No link to show." }, { status: 404, headers });
  const viewer = await getViewer();
  try {
    const found = await previewOf(url, { who: viewer?.id ?? addressKey(request.headers) ?? "someone" });
    if (!found) return Response.json({ error: "That page says nothing to show." }, { status: 404, headers });
    return Response.json(cardFrom(found), { headers });
  } catch (error) {
    if (error instanceof LimitError) return Response.json({ error: error.message }, { status: 429, headers });
    throw error;
  }
}
