// Scheduling a post (lib/posts/scheduled.ts): what the editor would publish, and when. Signed-in people only, from this
// site's own pages, as for publishing (app/api/posts/route.ts).
import { clientIdOk } from "@/lib/outbox/logic";
import { schedulePost, ScheduleError } from "@/lib/posts/scheduled";
import { getViewer } from "@/lib/accounts/session";

const LARGEST = 512 * 1024;

export async function POST(request: Request) {
  const from = request.headers.get("sec-fetch-site");
  if ((from && from !== "same-origin") || !(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  }
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to schedule a post." }, { status: 401 });
  if (Number(request.headers.get("content-length") ?? 0) > LARGEST) return Response.json({ error: "That post is too long." }, { status: 413 });
  let sent: { clientId?: unknown; post?: unknown; publishAt?: unknown } | null;
  try {
    const text = await request.text();
    if (text.length > LARGEST) return Response.json({ error: "That post is too long." }, { status: 413 });
    sent = JSON.parse(text) as typeof sent;
  } catch {
    return Response.json({ error: "The post did not arrive whole. Please try again." }, { status: 400 });
  }
  if (!sent || typeof sent !== "object" || !clientIdOk(sent.clientId)) return Response.json({ error: "The post did not arrive whole. Please try again." }, { status: 400 });
  try {
    // (scheduling is not for an outlet's team: it would go up later in the writer's own name, lib/accounts/teams.ts)
    if ((sent.post as { team?: unknown } | null | undefined)?.team) return Response.json({ error: "A post for an outlet cannot be scheduled. Publish it now." }, { status: 422 });
    const scheduled = await schedulePost(viewer.id, sent.post, sent.publishAt, sent.clientId);
    return Response.json({ id: scheduled.id, publishAt: scheduled.publishAt.toISOString(), url: "/you/scheduled" }, { status: 201 });
  } catch (error) {
    if (error instanceof ScheduleError) return Response.json({ error: error.message, field: error.field }, { status: 422 });
    console.error("scheduling failed", error);
    return Response.json({ error: "That could not be scheduled. Please try again." }, { status: 500 });
  }
}
