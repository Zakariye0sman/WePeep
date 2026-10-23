// "Download your data" (Settings): a copy of everything Prosophic holds about the signed-in person, as one file
// (lib/accounts/export.ts). Only ever their own, a few times a day at most, and their account is told each time it is done,
// so that a copy made by someone else who got into the account does not go unnoticed.
import { exportData } from "@/lib/accounts/export";
import { allowed, RULES } from "@/lib/moderation/limits";
import { notify } from "@/lib/notifications";
import { getViewer } from "@/lib/accounts/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  // (only this site's own pages may ask in someone's name: a browser says when a request comes from another site)
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin" && from !== "none") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (!allowed("exportData", viewer.id)) return Response.json({ error: RULES.exportData.say }, { status: 429 });
  const data = await exportData(viewer.id, new URL(request.url).origin.replace(/^http:\/\/(?!localhost)/, "https://"));
  if (!data) return Response.json({ error: "There is no such account." }, { status: 404 });
  await notify({ userId: viewer.id, kind: "ACCOUNT", detail: "A copy of your data was downloaded" });
  const day = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="prosophic-${viewer.username}-${day}.json"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
