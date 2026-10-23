// Liking a story, or taking the like back (lib/stories/index.ts). Its author is told of a like.
import { LimitError } from "@/lib/moderation/limits";
import { StoryError, likeStory } from "@/lib/stories";
import { getViewer } from "@/lib/accounts/session";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to like a story." }, { status: 401 });
  const { id } = await params;
  const asked = (await request.json().catch(() => null)) as { liked?: unknown } | null;
  try {
    return Response.json({ liked: await likeStory(viewer.id, id, typeof asked?.liked === "boolean" ? asked.liked : undefined) });
  } catch (error) {
    if (error instanceof LimitError) return Response.json({ error: error.message }, { status: 429 });
    if (error instanceof StoryError) return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
}
