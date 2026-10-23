// Liking a post, or taking the like back, without leaving the page: the feed of clips uses it, where a form that
// reloads the page would lose the reader's place, and a double tap on a picture or a video. Signed-in people only. With
// no body it switches the like; with {"liked": true} (a double tap) it only ever likes. (A like is shown and counted,
// and never changes where a post appears.)
import { db } from "@/lib/db";
import { LimitError } from "@/lib/moderation/limits";
import { getViewer } from "@/lib/accounts/session";
import { toggleLike } from "@/lib/posts/votes";

export async function POST(request: Request, { params }: RouteContext<"/api/posts/[id]/like">) {
  // only this site's own pages may act in someone's name: a browser says when a request comes from another site
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to like a post." }, { status: 401 });
  const { id } = await params;
  const want = await request.json().then((body: unknown) => (typeof (body as { liked?: unknown })?.liked === "boolean" ? (body as { liked: boolean }).liked : undefined), () => undefined);
  let liked: boolean;
  try {
    liked = await toggleLike(viewer.id, id, want);
  } catch (error) {
    if (error instanceof LimitError) return Response.json({ error: error.message }, { status: 429 });
    throw error;
  }
  const likes = await db.vote.count({ where: { postId: id, kind: "LIKE" } });
  return Response.json({ liked, likes });
}
