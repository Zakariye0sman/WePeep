// A message in its reader's language (lib/posts/translation.ts translateMessage): GET ?to=<language>, for someone in the
// conversation alone, when they tap Translate under it. How many the AI makes for one person in an hour is limited.
import { getViewer } from "@/lib/accounts/session";
import { LimitError } from "@/lib/moderation/limits";
import { translateMessage, TranslationError } from "@/lib/posts/translation";

export async function GET(request: Request, { params }: RouteContext<"/api/messages/[id]/translation">) {
  const headers = { "Cache-Control": "no-store" };
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to translate a message." }, { status: 401, headers });
  try {
    return Response.json(await translateMessage((await params).id, viewer.id, new URL(request.url).searchParams.get("to") ?? ""), { headers });
  } catch (error) {
    if (error instanceof LimitError) return Response.json({ error: error.message }, { status: 429, headers });
    if (error instanceof TranslationError) return Response.json({ error: error.message }, { status: error.status, headers });
    console.error("[translation] a message's failed", error);
    return Response.json({ error: "The translation could not be made just now. Please try again in a moment." }, { status: 500, headers });
  }
}
