// How many posts have come into a feed since a moment (?tab=breaking|following&since=<when the page was drawn>): what the
// "New posts" button over a feed says (components/feed/new-posts.tsx). Following needs the reader signed in.
import type { NextRequest } from "next/server";

import { FEED_TABS, newPostsSince, type FeedTab } from "@/lib/posts/queries";
import { getViewer } from "@/lib/accounts/session";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const tab = params.get("tab") ?? "";
  const since = new Date(params.get("since") ?? "");
  if (!(FEED_TABS as readonly string[]).includes(tab) || Number.isNaN(since.getTime())) return Response.json({ error: "Which feed, since when?" }, { status: 400 });
  const viewer = await getViewer();
  const count = await newPostsSince({ tab: tab as FeedTab, viewerId: viewer?.id, since });
  return Response.json({ count }, { headers: { "Cache-Control": "no-store" } });
}
