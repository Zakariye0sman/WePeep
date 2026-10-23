// A poll as it stands, for the person asking (lib/posts/polls.ts): how many chose each answer, whether it is still open, and
// their own answer if they gave one. Anyone may ask; who chose what is never in it.
import { pollFor } from "@/lib/posts/polls";
import { getViewer } from "@/lib/accounts/session";

export async function GET(_request: Request, { params }: RouteContext<"/api/polls/[id]">) {
  const viewer = await getViewer();
  const poll = await pollFor((await params).id, viewer?.id);
  if (!poll) return Response.json({ error: "This poll is no longer there." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return Response.json(poll, { headers: { "Cache-Control": "no-store" } });
}
