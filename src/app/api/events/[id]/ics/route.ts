// An event as a calendar file (lib/posts/events.ts, `icsFor`): "Add to calendar" opens it in the phone's or the computer's own
// calendar. Anyone may have it: the event is public, as its post is.
import { icsFor } from "@/lib/posts/events";
import { siteBase } from "@/lib/site/share";

export async function GET(_request: Request, { params }: RouteContext<"/api/events/[id]/ics">) {
  const id = (await params).id;
  const ics = await icsFor(id, siteBase());
  if (!ics) return new Response("Not found", { status: 404 });
  return new Response(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="prosophic-event.ics"`, "Cache-Control": "no-store" } });
}
