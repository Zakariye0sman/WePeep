// Answering a story's question (lib/stories/index.ts, answerStoryQuestion): a private message to its author.
import { LimitError } from "@/lib/moderation/limits";
import { getViewer } from "@/lib/accounts/session";
import { StoryError, answerStoryQuestion } from "@/lib/stories";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to answer." }, { status: 401 });
  const { id } = await params;
  const asked = (await request.json().catch(() => null)) as { answer?: unknown } | null;
  try {
    return Response.json(await answerStoryQuestion(viewer.id, id, typeof asked?.answer === "string" ? asked.answer : ""));
  } catch (error) {
    if (error instanceof LimitError) return Response.json({ error: error.message }, { status: 429 });
    if (error instanceof StoryError) return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
}
