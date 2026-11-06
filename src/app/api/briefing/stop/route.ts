// Stopping the daily briefing by email, from the link in each one (lib/posts/briefing.ts). The link opens a page with one
// button, so that a mail program that opens links to look at them stops nothing; a mail program's own "Unsubscribe"
// (RFC 8058, one click) posts here directly. Signed for the person it was sent to: nobody else can stop theirs.
import { db } from "@/lib/db";
import { briefingStopValid } from "@/lib/posts/briefing";

function page(title: string, body: string): Response {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>WePeop</title><style>body{font:16px/1.5 system-ui,-apple-system,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;color:#111513}button{font:inherit;font-weight:600;padding:.6rem 1.2rem;border:0;border-radius:999px;background:#08753a;color:#fff;cursor:pointer}</style></head><body><h1>${title}</h1>${body}</body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}

const NOT = () => page("This link does not work", "<p>Stop the briefing in WePeop&apos;s Settings, under Notifications.</p>");

function personOf(request: Request): string | null {
  const asked = new URL(request.url).searchParams;
  const userId = asked.get("u") ?? "";
  const token = asked.get("t") ?? "";
  return userId && token && briefingStopValid(userId, token) ? userId : null;
}

export async function GET(request: Request) {
  if (!personOf(request)) return NOT();
  return page("Stop the daily briefing by email?", '<form method="post"><button type="submit">Stop the emails</button></form><p>The briefing in the app stays as it is.</p>');
}

export async function POST(request: Request) {
  const userId = personOf(request);
  if (!userId) return NOT();
  await db.user.updateMany({ where: { id: userId }, data: { briefingEmail: false } });
  return page("Stopped", "<p>You will not get the daily briefing by email any more. To have it again, turn it on in Settings, under Notifications.</p>");
}
