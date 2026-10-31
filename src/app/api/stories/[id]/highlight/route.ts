// Keeping one's own story in a highlight on one's profile (POST: into one already made, or a new one with a title), or
// taking it out (DELETE): lib/stories/index.ts.
import { getViewer } from "@/lib/accounts/session";
import { StoryError, addToHighlight, takeOutOfHighlight } from "@/lib/stories";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await params;
  const asked = (await request.json().catch(() => null)) as { highlightId?: unknown; title?: unknown } | null;
  try {
    const highlightId = await addToHighlight(viewer.id, id, { highlightId: typeof asked?.highlightId === "string" ? asked.highlightId : undefined, title: typeof asked?.title === "string" ? asked.title : undefined });
    return Response.json({ highlightId });
  } catch (error) {
    if (error instanceof StoryError) return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await params;
  await takeOutOfHighlight(viewer.id, id);
  return Response.json({ ok: true });
}
