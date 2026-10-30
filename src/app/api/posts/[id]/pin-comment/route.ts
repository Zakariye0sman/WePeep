// Its author pins a comment above the others on their post, or unpins it (lib/posts/comments.ts), without leaving the
// clips. `commentId`: the comment, or null to unpin.
import { getViewer } from "@/lib/accounts/session";
import { CommentError, pinComment } from "@/lib/posts/comments";

export async function POST(request: Request, { params }: RouteContext<"/api/posts/[id]/pin-comment">) {
  // only this site's own pages may act in someone's name: a browser says when a request comes from another site
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to pin a comment." }, { status: 401 });
  const { id } = await params;
  const sent = (await request.json().catch(() => null)) as { commentId?: unknown } | null;
  const commentId = typeof sent?.commentId === "string" && sent.commentId.length <= 64 ? sent.commentId : null;
  try {
    await pinComment(viewer.id, id, commentId);
  } catch (error) {
    if (error instanceof CommentError) return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
  return Response.json({ pinnedId: commentId });
}
