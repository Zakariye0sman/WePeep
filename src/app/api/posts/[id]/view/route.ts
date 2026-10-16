// A clip watched, two seconds or more on the screen (components/clip-feed.tsx asks once a clip a page): one more on
// its count (lib/clips.ts, countView). Anyone may watch; only the number is kept, never who.
import { countView } from "@/lib/clips";
import { LimitError } from "@/lib/limits";
import { getViewer } from "@/lib/session";

export async function POST(request: Request, { params }: RouteContext<"/api/posts/[id]/view">) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  const { id } = await params;
  try {
    const views = await countView(id, viewer?.id);
    return views === null ? Response.json({ error: "There is no such clip." }, { status: 404 }) : Response.json({ views });
  } catch (error) {
    if (error instanceof LimitError) return Response.json({ error: error.message }, { status: 429 });
    throw error;
  }
}
