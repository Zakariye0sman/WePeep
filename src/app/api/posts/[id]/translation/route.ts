// A post in the reader's language (lib/posts/translation.ts): GET ?to=<language>. Anyone may ask, as anyone may read the post;
// how many the AI makes for one person (or, before sign-in, one connection) in an hour is limited.
import { addressKey, LimitError } from "@/lib/moderation/limits";
import { getViewer } from "@/lib/accounts/session";
import { translatePost, TranslationError } from "@/lib/posts/translation";

export async function GET(request: Request, { params }: RouteContext<"/api/posts/[id]/translation">) {
  const viewer = await getViewer();
  const who = viewer?.id ?? addressKey(request.headers) ?? "someone";
  const headers = { "Cache-Control": "no-store" };
  try {
    const translation = await translatePost((await params).id, new URL(request.url).searchParams.get("to") ?? "", who);
    return Response.json(translation, { headers });
  } catch (error) {
    if (error instanceof LimitError) return Response.json({ error: error.message }, { status: 429, headers });
    if (error instanceof TranslationError) return Response.json({ error: error.message }, { status: error.status, headers });
    console.error("[translation] failed", error);
    return Response.json({ error: "The translation could not be made just now. Please try again in a moment." }, { status: 500, headers });
  }
}
