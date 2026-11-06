// The posts someone saved, to keep copies of on their device for reading with no connection
// (components/posts/offline-saved.tsx): the latest SAVED_OFFLINE_MAX that are still up, each with its title. Theirs alone.
import { getViewer } from "@/lib/accounts/session";
import { db } from "@/lib/db";
import { SAVED_OFFLINE_MAX } from "@/lib/site";
import { excerpt } from "@/lib/site/format";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Not signed in." }, { status: 401, headers });
  const saves = await db.save.findMany({
    where: { userId: viewer.id, post: { removedAt: null } },
    orderBy: { createdAt: "desc" },
    take: SAVED_OFFLINE_MAX,
    select: { post: { select: { id: true, headline: true, body: true } } },
  });
  return Response.json({ owner: viewer.id, posts: saves.map(({ post }) => ({ id: post.id, title: post.headline || excerpt(post.body, 80) || "A saved post" })) }, { headers });
}
