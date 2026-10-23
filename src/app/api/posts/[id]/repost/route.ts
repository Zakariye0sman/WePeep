// Reposting a post, or taking the repost back, without leaving the page: the feed of clips uses it. Signed-in people
// only. (A repost lists the post on the reposter's profile and, in Following, for the people who follow them; it never
// changes where a post appears anywhere else: lib/posts/votes.ts.)
import { db } from "@/lib/db";
import { LimitError } from "@/lib/moderation/limits";
import { getViewer } from "@/lib/accounts/session";
import { toggleRepost } from "@/lib/posts/votes";

export async function POST(request: Request, { params }: RouteContext<"/api/posts/[id]/repost">) {
  // only this site's own pages may act in someone's name: a browser says when a request comes from another site
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to repost." }, { status: 401 });
  const { id } = await params;
  let reposted: boolean;
  try {
    reposted = await toggleRepost(viewer.id, id);
  } catch (error) {
    if (error instanceof LimitError) return Response.json({ error: error.message }, { status: 429 });
    throw error;
  }
  const reposts = await db.vote.count({ where: { postId: id, kind: "REPOST" } });
  return Response.json({ reposted, reposts });
}
