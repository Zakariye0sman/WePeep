// What Android asks this site before it lets the Prosophic app open the site's links as the app, with no browser bar
// (APP.md). An empty list until there is an Android app (lib/app.ts: assetLinks).
import { assetLinks } from "@/lib/app";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(assetLinks(), { headers: { "Cache-Control": "public, max-age=3600" } });
}
