// Saving a post, or taking it out of what was saved, without leaving the page (lib/posts/saves.ts): the Save buttons on
// cards, a post's page and a clip. Signed-in people only; nobody else ever sees what someone saved.
import { LimitError } from "@/lib/moderation/limits";
import { toggleSave } from "@/lib/posts/saves";
import { getViewer } from "@/lib/accounts/session";

export async function POST(request: Request, { params }: RouteContext<"/api/posts/[id]/save">) {
  // only this site's own pages may act in someone's name: a browser says when a request comes from another site
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to save a post." }, { status: 401 });
  const { id } = await params;
  try {
    return Response.json({ saved: await toggleSave(viewer.id, id) });
  } catch (error) {
    if (error instanceof LimitError) return Response.json({ error: error.message }, { status: 429 });
    throw error;
  }
}
