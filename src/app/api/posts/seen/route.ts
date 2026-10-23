// Cards seen in a feed (components/feed/seen-in-feed.tsx): one more on each one's count (lib/posts/insights.ts), for their authors'
// Insights. Anyone may look; only the numbers are kept, never who, and an author's own looking is not counted.
import { countSeen } from "@/lib/posts/insights";
import { LimitError, addressKey } from "@/lib/moderation/limits";
import { getViewer } from "@/lib/accounts/session";

export async function POST(request: Request) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = Array.isArray(body?.ids) ? body.ids.filter((id): id is string => typeof id === "string") : [];
  try {
    return Response.json({ counted: await countSeen(ids, viewer?.id ?? null, viewer?.id ?? addressKey(request.headers) ?? "someone") });
  } catch (error) {
    if (error instanceof LimitError) return Response.json({ error: error.message }, { status: 429 });
    throw error;
  }
}
