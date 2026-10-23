// A clip watched, two seconds or more on the screen (components/clips/clip-feed.tsx asks once a clip a page), or a post
// opened, two seconds on its page (components/posts/count-view.tsx): one more on its count (lib/clips/index.ts, countView). Anyone
// may look; only the number is kept, never who, and its author's own looking is not counted.
import { countView } from "@/lib/clips";
import { LimitError } from "@/lib/moderation/limits";
import { getViewer } from "@/lib/accounts/session";

export async function POST(request: Request, { params }: RouteContext<"/api/posts/[id]/view">) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  const { id } = await params;
  try {
    const views = await countView(id, viewer?.id);
    return views === null ? Response.json({ error: "There is no such post." }, { status: 404 }) : Response.json({ views });
  } catch (error) {
    if (error instanceof LimitError) return Response.json({ error: error.message }, { status: 429 });
    throw error;
  }
}
