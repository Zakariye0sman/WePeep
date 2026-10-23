// Going, interested, or neither, for an event (lib/posts/events.ts). Signed-in people only, from this site's own pages.
import { EventError, answerEvent } from "@/lib/posts/events";
import { LimitError } from "@/lib/moderation/limits";
import { getViewer } from "@/lib/accounts/session";

export async function POST(request: Request, { params }: RouteContext<"/api/events/[id]/answer">) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to answer." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { answer?: unknown } | null;
  const answer = body?.answer;
  if (answer !== "going" && answer !== "interested" && answer !== "none") return Response.json({ error: "Going, interested, or neither." }, { status: 400 });
  try {
    return Response.json(await answerEvent(viewer.id, (await params).id, answer));
  } catch (error) {
    if (error instanceof EventError) return Response.json({ error: error.message }, { status: 400 });
    if (error instanceof LimitError) return Response.json({ error: error.message }, { status: 429 });
    throw error;
  }
}
