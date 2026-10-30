// The words a reporter put on a video (lib/media/video-words.ts), as a WebVTT caption track: what a <track> on the
// video reads. Shown to exactly the people the video itself is shown to.
import { db } from "@/lib/db";
import { mediaFor } from "@/lib/media/serve";
import { readWords, webVtt } from "@/lib/media/video-words";

const notFound = () => new Response("Not found", { status: 404 });

export async function GET(_request: Request, context: RouteContext<"/media/[id]/words">) {
  const { id } = await context.params;
  const asset = await mediaFor(id);
  if (!asset || asset.kind !== "VIDEO") return notFound();
  const words = readWords((await db.mediaAsset.findUnique({ where: { id }, select: { words: true } }))?.words ?? null);
  if (!words) return notFound();
  return new Response(webVtt(words), {
    headers: {
      "Content-Type": "text/vtt; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      // (changed only with the video: a day, and never in a shared cache for an unpublished one)
      "Cache-Control": asset.published ? "public, max-age=86400" : "private, no-store",
    },
  });
}
