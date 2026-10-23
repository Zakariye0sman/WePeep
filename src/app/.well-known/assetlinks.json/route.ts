// What Android asks this site before it lets the Prosophic app open the site's links as the app, with no browser bar
// (docs/decisions/app-plan.md). An empty list until there is an Android app (lib/site/app.ts: assetLinks).
import { assetLinks } from "@/lib/site/app";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(assetLinks(), { headers: { "Cache-Control": "public, max-age=3600" } });
}
