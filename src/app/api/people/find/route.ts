// Finding friends: fingerprints of email addresses, made on the phone (lib/social/find.ts). Nothing of what is sent is kept.
import { getViewer } from "@/lib/accounts/session";
import { FindError, findByFingerprints } from "@/lib/social/find";

export async function POST(request: Request) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in first." }, { status: 401 });
  const asked = (await request.json().catch(() => null)) as { fingerprints?: unknown } | null;
  const fingerprints = Array.isArray(asked?.fingerprints) ? asked.fingerprints.filter((one): one is string => typeof one === "string") : [];
  try {
    return Response.json({ people: await findByFingerprints(viewer.id, fingerprints) });
  } catch (error) {
    if (error instanceof FindError) return Response.json({ error: error.message }, { status: 429 });
    throw error;
  }
}
