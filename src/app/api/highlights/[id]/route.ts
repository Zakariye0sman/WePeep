// Taking a whole highlight off one's profile (DELETE): lib/stories/index.ts.
import { getViewer } from "@/lib/accounts/session";
import { deleteHighlight } from "@/lib/stories";

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await params;
  await deleteHighlight(viewer.id, id);
  return Response.json({ ok: true });
}
