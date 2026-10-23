// Someone is writing in a conversation (lib/messages/index.ts, `signalTyping`): the others with it open are told who, never
// what. Sent by the page now and then while they type (components/messages/typing.tsx). Answers nothing either way.
import { signalTyping } from "@/lib/messages";
import { getViewer } from "@/lib/accounts/session";

export async function POST(request: Request, { params }: RouteContext<"/api/messages/[id]/typing">) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return new Response(null, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return new Response(null, { status: 401 });
  await signalTyping(viewer.id, (await params).id);
  return new Response(null, { status: 204 });
}
