// A post as a card another website shows in a frame (lib/site/embed.ts): any site may frame this address, and nothing
// on it runs. A post taken down, or a reply, is not shown: the frame says it is not here now.
import { db } from "@/lib/db";
import { embedGone, embedPage } from "@/lib/site/embed";

/** What a frame of it may do: show this site's pictures and fonts, with its own styles, and nothing else. */
const RULES = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": "default-src 'none'; img-src 'self'; font-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors *",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Cross-Origin-Resource-Policy": "cross-origin",
  // (the same for every reader: a label that changes reaches the frames within minutes)
  "Cache-Control": "public, max-age=300",
};

export async function GET(request: Request, { params }: RouteContext<"/embed/[id]">) {
  const { id } = await params;
  const theme = new URL(request.url).searchParams.get("theme") === "dark" ? "dark" : "light";
  const post = await db.post.findUnique({
    where: { id },
    select: {
      id: true,
      headline: true,
      body: true,
      status: true,
      stance: true,
      createdAt: true,
      anonymous: true,
      sensitive: true,
      placeShownAt: true,
      removedAt: true,
      parentId: true,
      location: { select: { name: true } },
      author: { select: { username: true, displayName: true } },
      media: { where: { status: "READY" }, orderBy: { createdAt: "asc" }, take: 10, select: { id: true, kind: true, altText: true } },
      claims: { select: { independentSourceCount: true } },
      verifications: { where: { withdrawnAt: null }, orderBy: { createdAt: "desc" }, take: 1, select: { kind: true, verifier: { select: { username: true, displayName: true } } } },
    },
  });
  if (!post || post.removedAt || post.parentId) return new Response(embedGone(theme), { status: 404, headers: RULES });
  return new Response(embedPage(post, theme), { headers: RULES });
}
