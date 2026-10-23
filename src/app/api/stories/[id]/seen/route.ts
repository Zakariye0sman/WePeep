// A story seen (lib/stories/index.ts): noted once, so that it is not new to this person again; its author sees a number.
import { seeStory } from "@/lib/stories";
import { getViewer } from "@/lib/accounts/session";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await params;
  await seeStory(viewer.id, id);
  return Response.json({ seen: true });
}
