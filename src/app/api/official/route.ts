// What official bodies are saying, for the map (lib/places/official.ts). The same for everyone, and nothing is asked of
// the reader: the map's "Official" button fetches it from here, so that their browser talks to none of those bodies.
import { officialReport } from "@/lib/places/official";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(await officialReport(), { headers: { "Cache-Control": "public, max-age=60" } });
}
