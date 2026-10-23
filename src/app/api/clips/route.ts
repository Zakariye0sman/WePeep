// The next page of clips, as a feed is scrolled, or a feed's first page as the watcher swipes to it (lib/clips/index.ts).
// Anyone may read it: clips are public posts (Following and Local need someone signed in, and say so).
import { clipFeed } from "@/lib/clips";
import { getViewer } from "@/lib/accounts/session";

export async function GET(request: Request) {
  const asked = new URL(request.url).searchParams;
  const after = asked.get("after");
  const place = asked.get("place");
  const section = asked.get("section");
  const viewer = await getViewer();
  const page = await clipFeed({
    after: after && after.length <= 64 ? after : null,
    placeSlug: place && place.length <= 120 ? place : null,
    viewerId: viewer?.id ?? null,
    // (one of the clips' feeds, lib/clips/genres.ts: anything else is For you)
    section: section && section.length <= 32 ? section : null,
  });
  return Response.json(page, { headers: { "Cache-Control": "private, no-store" } });
}
