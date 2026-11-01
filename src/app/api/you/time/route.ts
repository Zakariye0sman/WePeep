// A teen's time in the app (lib/accounts/teens.ts): GET says whether they are stopped now, and POST, a minute at a time
// from components/safety/teen-time.tsx, counts one. Nothing for anyone else.
import { getViewer } from "@/lib/accounts/session";
import { countMinute, standingOf } from "@/lib/accounts/teens";

export const dynamic = "force-dynamic";

export async function GET() {
  const viewer = await getViewer();
  return Response.json({ stop: viewer?.teen ? await standingOf(viewer.id) : null });
}

export async function POST(request: Request) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in first." }, { status: 401 });
  return Response.json({ stop: viewer.teen ? await countMinute(viewer.id) : null });
}
