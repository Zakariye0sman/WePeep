// Whether an upload is ready: asked by the composer while a video's faces are being blurred. Only the person who
// uploaded it is told anything.
import { db } from "@/lib/db";
import { getViewer } from "@/lib/session";

export async function GET(_request: Request, context: RouteContext<"/api/media/[id]">) {
  const { id } = await context.params;
  const viewer = await getViewer();
  const asset = viewer ? await db.mediaAsset.findUnique({ where: { id }, select: { uploaderId: true, status: true, faceBlurApplied: true } }) : null;
  if (!viewer || !asset || asset.uploaderId !== viewer.id) return Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return Response.json({ id, status: asset.status, faceBlurApplied: asset.faceBlurApplied }, { headers: { "Cache-Control": "no-store" } });
}
