// Publishing a post. Signed-in people only. The editor sends here, and so does the outbox (lib/outbox), which sends
// what was written with no connection once there is one. Each post comes with an identifier its device made, and a
// post sent twice is published once (lib/posts/create.ts).
import { clientIdOk } from "@/lib/outbox/logic";
import { createPost, PostError } from "@/lib/posts/create";
import { getViewer } from "@/lib/accounts/session";
import { postForOutlet, TeamError } from "@/lib/accounts/teams";

/** A page's worth of text and a few dozen addresses: far more than any post, far less than could be a burden. */
const LARGEST = 512 * 1024;

export async function POST(request: Request) {
  // Only this site's own pages may publish in someone's name: a form on another site cannot send JSON, and a browser
  // says when a request comes from another site.
  const from = request.headers.get("sec-fetch-site");
  if ((from && from !== "same-origin") || !(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  }
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to publish." }, { status: 401 });
  if (Number(request.headers.get("content-length") ?? 0) > LARGEST) return Response.json({ error: "That post is too long." }, { status: 413 });
  let sent: { clientId?: unknown; post?: unknown } | null;
  try {
    const text = await request.text();
    if (text.length > LARGEST) return Response.json({ error: "That post is too long." }, { status: 413 });
    sent = JSON.parse(text) as { clientId?: unknown; post?: unknown } | null;
  } catch {
    return Response.json({ error: "The post did not arrive whole. Please try again." }, { status: 400 });
  }
  if (!sent || typeof sent !== "object" || !clientIdOk(sent.clientId)) return Response.json({ error: "The post did not arrive whole. Please try again." }, { status: 400 });
  try {
    // (written for an outlet, by someone on its team: lib/accounts/teams.ts says whether they may, and what happens to it)
    const outlet = (sent.post as { team?: unknown } | null | undefined)?.team;
    if (typeof outlet === "string" && outlet) return Response.json(await postForOutlet(viewer.id, outlet, sent.post, sent.clientId), { status: 201 });
    const created = await createPost(viewer.id, sent.post, { clientId: sent.clientId });
    return Response.json({ id: created.id, url: created.rootId === created.id ? `/post/${created.id}` : `/post/${created.rootId}#post-${created.id}` }, { status: 201 });
  } catch (error) {
    if (error instanceof PostError) return Response.json({ error: error.message, field: error.field }, { status: 422 });
    if (error instanceof TeamError) return Response.json({ error: error.message }, { status: 403 });
    console.error("publishing failed", error);
    return Response.json({ error: "That could not be published. Please try again." }, { status: 500 });
  }
}
