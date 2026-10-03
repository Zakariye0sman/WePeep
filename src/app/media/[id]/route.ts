// Serving an uploaded file. A file is public once it is part of a post (or cited as evidence) that has not been taken
// down; before that, only the person who uploaded it can see it.
import { db } from "@/lib/db";
import { parseRange } from "@/lib/media/upload";
import { mayViewMessagePhoto } from "@/lib/messages";
import { getViewer } from "@/lib/session";
import { getStorage } from "@/lib/storage";

const notFound = () => new Response("Not found", { status: 404 });

export async function GET(request: Request, context: RouteContext<"/media/[id]">) {
  const { id } = await context.params;
  const asset = await db.mediaAsset.findUnique({
    where: { id },
    select: {
      status: true,
      storageKey: true,
      mimeType: true,
      kind: true,
      uploaderId: true,
      post: { select: { removedAt: true } },
      evidence: { select: { claim: { select: { post: { select: { removedAt: true } } } } }, take: 5 },
      counterEvidence: { select: { claim: { select: { post: { select: { removedAt: true } } } } }, take: 5 },
    },
  });
  if (!asset || asset.status !== "READY") return notFound();
  const published =
    (asset.post && !asset.post.removedAt) || [...asset.evidence, ...asset.counterEvidence].some((cited) => !cited.claim.post.removedAt);
  if (!published) {
    const viewer = await getViewer();
    const moderatorLooking = viewer && (viewer.role === "MODERATOR" || viewer.role === "ADMIN") && (await db.flag.count({ where: { status: "OPEN", message: { mediaId: id } } })) > 0;
    if (!viewer || (viewer.id !== asset.uploaderId && !moderatorLooking && !(await mayViewMessagePhoto(viewer.id, id)))) return notFound();
  }
  const data = await getStorage().get(asset.storageKey);
  if (!data) return notFound();

  const headers = new Headers({
    "Content-Type": asset.mimeType,
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": "inline",
    // (a file never changes once stored; an unpublished one must not be kept by shared caches)
    "Cache-Control": published ? "public, max-age=31536000, immutable" : "private, no-store",
    // an uploaded document is shown as a document and nothing more: it may not run scripts or reach this site
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  });
  const range = parseRange(request.headers.get("range"), data.length);
  if (range === "unsatisfiable") {
    headers.set("Content-Range", `bytes */${data.length}`);
    return new Response(null, { status: 416, headers });
  }
  if (range) {
    const part = data.subarray(range.start, range.end + 1);
    headers.set("Content-Range", `bytes ${range.start}-${range.end}/${data.length}`);
    headers.set("Content-Length", String(part.length));
    return new Response(new Uint8Array(part), { status: 206, headers });
  }
  headers.set("Content-Length", String(data.length));
  return new Response(new Uint8Array(data), { status: 200, headers });
}
