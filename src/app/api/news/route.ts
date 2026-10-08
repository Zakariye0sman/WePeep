// The News page's data: the headlines for a topic (?topic=), or a search across every topic (?q=), and as many more
// screenfuls of older ones as were asked for (?more=). Open to anyone: reading needs no account. A reader only ever
// waits for a source that is due; everything else comes from what is kept.
import { after, type NextRequest } from "next/server";

import { newsService } from "@/lib/news";
import { UNAVAILABLE } from "@/lib/news/service";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  try {
    const page = await newsService().page(params.get("topic"), params.get("q"), { more: Number(params.get("more")) || 0 });
    // The reports on the page that have no score yet get their turn with the AI once this answer has been sent (it
    // paces itself, and the background worker does the same when nobody is reading).
    if (page.scoring) after(() => newsService().scoreDue().catch((error) => console.error("the news could not be scored", error)));
    return Response.json(page, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("the news could not be drawn", error);
    return Response.json({ error: UNAVAILABLE }, { status: 500 });
  }
}
