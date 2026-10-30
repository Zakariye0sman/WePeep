// A reporter's evidence file for one of their posts, as a download (lib/safety/evidence.ts). Theirs alone: anyone else
// is told there is no such file, whether or not the post exists.
import { getViewer } from "@/lib/accounts/session";
import { allowed, RULES } from "@/lib/moderation/limits";
import { evidenceFile } from "@/lib/safety/evidence";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: RouteContext<"/post/[id]/evidence">) {
  // (only this site's own pages may ask in someone's name: a browser says when a request comes from another site)
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin" && from !== "none") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (!allowed("evidenceFile", viewer.id)) return Response.json({ error: RULES.evidenceFile.say }, { status: 429 });
  const { id } = await params;
  const file = await evidenceFile(id, viewer.id, new URL(request.url).origin.replace(/^http:\/\/(?!localhost)/, "https://"));
  if (!file) return Response.json({ error: "There is no evidence file for that." }, { status: 404 });
  return new Response(JSON.stringify(file, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="prosophic-evidence-${id}.json"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
