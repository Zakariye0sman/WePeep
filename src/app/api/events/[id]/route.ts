// An event as it stands (lib/posts/events.ts): how many are going and interested, and the asker's own answer. Anyone may ask;
// who answered what is never in it.
import { eventFor } from "@/lib/posts/events";
import { getViewer } from "@/lib/accounts/session";

export async function GET(_request: Request, { params }: RouteContext<"/api/events/[id]">) {
  const viewer = await getViewer();
  const event = await eventFor((await params).id, viewer?.id);
  if (!event) return Response.json({ error: "This gathering is no longer there." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return Response.json(event, { headers: { "Cache-Control": "no-store" } });
}
