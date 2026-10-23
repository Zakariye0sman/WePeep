// Answering a story: a private message to its author, saying which story it answers (lib/stories/index.ts).
import { StoryError, replyToStory } from "@/lib/stories";
import { getViewer } from "@/lib/accounts/session";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to answer a story." }, { status: 401 });
  const { id } = await params;
  const asked = (await request.json().catch(() => null)) as { body?: unknown } | null;
  try {
    return Response.json(await replyToStory(viewer.id, id, typeof asked?.body === "string" ? asked.body : ""));
  } catch (error) {
    if (error instanceof StoryError) return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
}
