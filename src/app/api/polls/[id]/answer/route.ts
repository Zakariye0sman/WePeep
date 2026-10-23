// Answering a poll, once (lib/posts/polls.ts). Signed-in people only, from this site's own pages.
import { LimitError } from "@/lib/moderation/limits";
import { PollError, answerPoll } from "@/lib/posts/polls";
import { getViewer } from "@/lib/accounts/session";

export async function POST(request: Request, { params }: RouteContext<"/api/polls/[id]/answer">) {
  // only this site's own pages may act in someone's name: a browser says when a request comes from another site
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to answer a poll." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { optionId?: unknown } | null;
  if (typeof body?.optionId !== "string") return Response.json({ error: "Choose an answer." }, { status: 400 });
  try {
    return Response.json(await answerPoll(viewer.id, (await params).id, body.optionId));
  } catch (error) {
    if (error instanceof PollError) return Response.json({ error: error.message }, { status: 400 });
    if (error instanceof LimitError) return Response.json({ error: error.message }, { status: 429 });
    throw error;
  }
}
