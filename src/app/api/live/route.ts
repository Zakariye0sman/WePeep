// The connection a signed-in person's page keeps open, to be told at once when something changes for them (lib/notifications/live.ts):
// a stream of small events, each only saying WHAT changed. The page then asks for itself again, so nothing private
// travels on this connection and nothing is trusted from it.
import { db } from "@/lib/db";
import { listen } from "@/lib/notifications/live";
import { getViewer } from "@/lib/accounts/session";

export const dynamic = "force-dynamic";

/** A line now and then, so that nothing between the server and the phone closes a connection it thinks is idle. */
const STILL_HERE_MS = 25_000;

const seen = (userId: string) => db.user.update({ where: { id: userId }, data: { lastActiveAt: new Date() } }).catch(() => undefined);

export async function GET(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return new Response("Sign in first.", { status: 401 });
  const encoder = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let over = false;
      const send = (text: string) => {
        if (over) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };
      const unlisten = listen(viewer.id, (event) => send(`data: ${JSON.stringify(event)}\n\n`));
      if (!unlisten) {
        // (too many pages open already: this one is told to stop asking, and looks now and then instead)
        controller.enqueue(encoder.encode("event: full\ndata: {}\n\n"));
        controller.close();
        return;
      }
      const beat = setInterval(() => send(": still here\n\n"), STILL_HERE_MS);
      stop = () => {
        if (over) return;
        over = true;
        clearInterval(beat);
        unlisten();
        void seen(viewer.id);   // (when they were last here, for the people they talk with, if they allow it)
        try {
          controller.close();
        } catch {
          /* closed already */
        }
      };
      request.signal.addEventListener("abort", stop);
      send("retry: 5000\n\n");
      void seen(viewer.id);
    },
    cancel() {
      stop();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
