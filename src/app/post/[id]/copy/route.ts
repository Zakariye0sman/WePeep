// A post's picture or video to keep, with its credit burnt in (lib/media/credit-copy.tsx). The app's: for someone signed
// in, as its rules are about who is asking. Never kept or cached: the label on a copy is the label when it was saved.
import { getViewer } from "@/lib/accounts/session";
import { copyOfPost, CopyError } from "@/lib/media/credit-copy";
import { LimitError, take } from "@/lib/moderation/limits";

export async function GET(_request: Request, { params }: RouteContext<"/post/[id]/copy">) {
  const { id } = await params;
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to save a copy." }, { status: 401 });
  try {
    take("saveCopy", viewer.id);
    const { data, mimeType, name } = await copyOfPost(id, viewer.id);
    return new Response(new Uint8Array(data), {
      headers: { "Content-Type": mimeType, "Content-Disposition": `attachment; filename="${name}"`, "Content-Length": String(data.length), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    if (error instanceof CopyError || error instanceof LimitError) return Response.json({ error: error.message }, { status: 403 });
    throw error;
  }
}
