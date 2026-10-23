// Adding a story (lib/stories/index.ts): a picture or a video uploaded first (/api/media), or a few words; or a duet, which
// answers another story side by side. Signed-in people only, from this site's own pages.
import { StoryError, createStory } from "@/lib/stories";
import { getViewer } from "@/lib/accounts/session";

export async function POST(request: Request) {
  // only this site's own pages may act in someone's name: a browser says when a request comes from another site
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to add a story." }, { status: 401 });
  try {
    return Response.json(await createStory(viewer.id, await request.json().catch(() => null)));
  } catch (error) {
    if (error instanceof StoryError) return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
}
