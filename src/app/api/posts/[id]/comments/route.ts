// The comments on a post, for the panel beside a clip (lib/posts/comments.ts). Anyone may read them: they are public
// posts. (Writing one is publishing a reply: POST /api/posts.)
import { commentsOn } from "@/lib/posts/comments";
import { getViewer } from "@/lib/accounts/session";

export async function GET(_request: Request, { params }: RouteContext<"/api/posts/[id]/comments">) {
  const { id } = await params;
  const viewer = await getViewer();
  const list = id.length <= 64 ? await commentsOn(id, viewer?.id ?? null) : null;
  if (!list) return Response.json({ error: "That post is no longer there." }, { status: 404 });
  return Response.json(list, { headers: { "Cache-Control": "private, no-store" } });
}
