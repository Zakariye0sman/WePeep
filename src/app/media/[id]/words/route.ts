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
  // (the reporter's own words, or, with none, the captions the AI made for its speech: lib/media/auto-captions.ts)
  const row = await db.mediaAsset.findUnique({ where: { id }, select: { words: true, autoWords: true } });
  const words = readWords(row?.words ?? null) ?? readWords(row?.autoWords ?? null);
  if (!words) return notFound();
  return new Response(webVtt(words), {
    headers: {
      "Content-Type": "text/vtt; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      // (minutes, as for the video itself: app/media/[id]/route.ts)
      "Cache-Control": asset.published ? "public, max-age=600" : "private, no-store",
    },
  });
}
