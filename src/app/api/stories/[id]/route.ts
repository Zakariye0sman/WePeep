// Taking one's own story down before its day is up (lib/stories/index.ts).
import { deleteStory } from "@/lib/stories";
import { getViewer } from "@/lib/accounts/session";

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await params;
  return (await deleteStory(viewer.id, id)) ? Response.json({ deleted: true }) : Response.json({ error: "That story is not yours, or is gone." }, { status: 404 });
}
