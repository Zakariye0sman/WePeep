// Whether an upload is ready: asked by the composer while a video's faces are being blurred. Only the person who
// uploaded it is told anything. And its description, set by them while they write the post it is for (PATCH).
import { db } from "@/lib/db";
import { describeUpload } from "@/lib/media/upload";
import { getViewer } from "@/lib/accounts/session";

export async function GET(_request: Request, context: RouteContext<"/api/media/[id]">) {
  const { id } = await context.params;
  const viewer = await getViewer();
  const asset = viewer ? await db.mediaAsset.findUnique({ where: { id }, select: { uploaderId: true, status: true, faceBlurApplied: true } }) : null;
  if (!viewer || !asset || asset.uploaderId !== viewer.id) return Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return Response.json({ id, status: asset.status, faceBlurApplied: asset.faceBlurApplied }, { headers: { "Cache-Control": "no-store" } });
}

/** Sets the description of a picture or a video not yet in a post: `{ altText }`. */
export async function PATCH(request: Request, context: RouteContext<"/api/media/[id]">) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to describe a file." }, { status: 401 });
  const sent = (await request.json().catch(() => null)) as { altText?: unknown } | null;
  if (typeof sent?.altText !== "string") return Response.json({ error: "The description did not arrive. Please try again." }, { status: 400 });
  const { id } = await context.params;
  if (!(await describeUpload(viewer.id, id, sent.altText))) return Response.json({ error: "That file can no longer be described here." }, { status: 404 });
  return Response.json({ id }, { headers: { "Cache-Control": "no-store" } });
}
