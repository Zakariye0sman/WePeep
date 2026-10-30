// "I saw this too" on a report, or taking it back, without leaving the page (components/posts/corroborate-button.tsx).
// Signed-in people only. It counts towards the report's confidence meter and never changes its label
// (lib/posts/corroboration.ts). `distance`: how far from the report's place the person was, in metres, as their phone
// worked it out; their position is never sent.
import { LimitError } from "@/lib/moderation/limits";
import { getViewer } from "@/lib/accounts/session";
import { toggleCorroborate, witnessesOf } from "@/lib/posts/corroboration";

export async function POST(request: Request, { params }: RouteContext<"/api/posts/[id]/corroborate">) {
  // only this site's own pages may act in someone's name: a browser says when a request comes from another site
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to say you saw it." }, { status: 401 });
  const { id } = await params;
  const sent = (await request.json().catch(() => null)) as { distance?: unknown } | null;
  const distance = typeof sent?.distance === "number" ? sent.distance : null;
  let said: boolean;
  try {
    said = await toggleCorroborate(viewer.id, id, distance);
  } catch (error) {
    if (error instanceof LimitError) return Response.json({ error: error.message }, { status: 429 });
    throw error;
  }
  return Response.json({ said, ...(await witnessesOf(id)) });
}
