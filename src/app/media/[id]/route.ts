// Serving an uploaded file. A file is public once it is part of a post (or cited as evidence) that has not been taken
// down; before that, only the person who uploaded it can see it (lib/media/serve.ts decides).
import { mediaFor } from "@/lib/media/serve";
import { parseRange } from "@/lib/media/upload";
import { getStorage } from "@/lib/storage";

const notFound = () => new Response("Not found", { status: 404 });

export async function GET(request: Request, context: RouteContext<"/media/[id]">) {
  const { id } = await context.params;
  const asset = await mediaFor(id);
  if (!asset) return notFound();
  const { published } = asset;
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
