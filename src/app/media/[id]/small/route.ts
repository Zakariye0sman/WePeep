// A small picture of an uploaded picture or video (lib/media/small.ts), for the map's bubbles and for what a video
// shows before it plays. Shown to exactly the people the file itself is shown to.
import { mediaFor } from "@/lib/media/serve";
import { smallPictures } from "@/lib/media/small";
import { getStorage } from "@/lib/storage";

const notFound = () => new Response("Not found", { status: 404 });

export async function GET(_request: Request, context: RouteContext<"/media/[id]/small">) {
  const { id } = await context.params;
  const asset = await mediaFor(id);
  if (!asset || asset.kind === "DOCUMENT" || asset.kind === "AUDIO") return notFound();   // (no picture to make small)
  const { kind, storageKey } = asset;
  const small = await smallPictures().get(id, kind, () => getStorage().get(storageKey));
  if (!small) return notFound();
  return new Response(new Uint8Array(small), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(small.length),
      "X-Content-Type-Options": "nosniff",
      // (minutes, as for the file itself: app/media/[id]/route.ts)
      "Cache-Control": asset.published ? "public, max-age=600" : "private, no-store",
    },
  });
}
