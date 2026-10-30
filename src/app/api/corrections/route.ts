// Every post corrected, or now disputed or rated false, since `since` (an ISO time; at most 60 days back): for a phone to
// compare with the posts it watched, which it keeps to itself (components/posts/watched.ts, lib/posts/changes.ts). The
// list is the same for everyone and public on the posts themselves, so asking for it says nothing about what anyone
// watched. Signed in, each change also says whether that person was told of it already (their own notifications).
import { getViewer } from "@/lib/accounts/session";
import { recentChanges } from "@/lib/posts/corrections";

export async function GET(request: Request) {
  const asked = Date.parse(new URL(request.url).searchParams.get("since") ?? "");
  const now = new Date();
  const viewer = await getViewer();
  const changes = await recentChanges(new Date(Number.isNaN(asked) ? 0 : asked), viewer?.id ?? null, now);
  return Response.json({ now: now.toISOString(), changes }, { headers: { "cache-control": "private, no-store" } });
}
