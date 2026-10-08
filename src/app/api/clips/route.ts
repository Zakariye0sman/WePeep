// The next page of clips, as the feed is scrolled (lib/clips.ts). Anyone may read it: clips are public posts.
import { clipFeed } from "@/lib/clips";
import { getViewer } from "@/lib/session";

export async function GET(request: Request) {
  const asked = new URL(request.url).searchParams;
  const after = asked.get("after");
  const place = asked.get("place");
  const viewer = await getViewer();
  const page = await clipFeed({
    after: after && after.length <= 64 ? after : null,
    placeSlug: place && place.length <= 120 ? place : null,
    viewerId: viewer?.id ?? null,
  });
  return Response.json(page, { headers: { "Cache-Control": "private, no-store" } });
}
