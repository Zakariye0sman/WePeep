// "Helpful" on a comment (lib/posts/appreciation.ts): from the clips' comment sheet.
import { getViewer } from "@/lib/accounts/session";
import { LimitError } from "@/lib/moderation/limits";
import { AppreciationError, toggleHelpfulComment } from "@/lib/posts/appreciation";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await params;
  try {
    return Response.json({ helpful: await toggleHelpfulComment(viewer.id, id) });
  } catch (error) {
    if (error instanceof LimitError) return Response.json({ error: error.message }, { status: 429 });
    if (error instanceof AppreciationError) return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
}
