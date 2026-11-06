// Search's suggestions while someone types (lib/search/suggest.ts). Slowed for a flood from one account or connection,
// counted in memory only, as all such counts are (lib/moderation/limits.ts).
import { headers } from "next/headers";

import { getViewer } from "@/lib/accounts/session";
import { addressKey, allowed } from "@/lib/moderation/limits";
import { suggestionsFor } from "@/lib/search/suggest";

export async function GET(request: Request) {
  const viewer = await getViewer();
  const who = viewer?.id ?? addressKey(await headers());
  if (who && !allowed("suggest", who)) return Response.json({ people: [], places: [], tag: null }, { status: 429 });
  const typed = new URL(request.url).searchParams.get("q") ?? "";
  return Response.json(await suggestionsFor(typed, viewer?.id ?? null), { headers: { "Cache-Control": "private, no-store" } });
}
