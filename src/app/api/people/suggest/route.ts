// Who to mention, while writing (?q=what has been typed after the "@"): the list under the box
// (components/posts/mentions.tsx). Only for someone signed in, who is writing; who may be suggested is lib/search/index.ts's rule.
import type { NextRequest } from "next/server";

import { peopleStartingWith } from "@/lib/search";
import { getViewer } from "@/lib/accounts/session";

export async function GET(request: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return Response.json({ people: [] }, { status: 401 });
  const people = await peopleStartingWith(request.nextUrl.searchParams.get("q") ?? "", viewer.id);
  return Response.json({ people }, { headers: { "Cache-Control": "no-store" } });
}
