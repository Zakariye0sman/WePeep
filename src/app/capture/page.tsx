// The camera: what the app's round button opens (components/capture.tsx). Someone not signed in sees the camera too,
// and is asked to sign in the moment they go to record. In the app only: on the website this page says so. (The app
// opens on Home: the owner, 14 October 2026, "it shouldnt be camera first".) `?answer=<post>`: the clip is made to
// answer that post ("Answer with a clip", on each clip in the feed), and quotes it.
import type { Metadata } from "next";

import { Capture } from "@/components/capture";
import { db } from "@/lib/db";
import { excerpt } from "@/lib/format";
import { getViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Record" };
export const dynamic = "force-dynamic";

export default async function CapturePage({ searchParams }: PageProps<"/capture">) {
  const viewer = await getViewer();
  if (!viewer) return <Capture viewerId={null} homePlace={null} places={[]} />;
  const asked = (await searchParams).answer;
  const [places, me, answered] = await Promise.all([
    db.location.findMany({ orderBy: { name: "asc" }, take: 200, select: { name: true } }),
    db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { name: true } } } }),
    typeof asked === "string" ? db.post.findUnique({ where: { id: asked }, select: { id: true, parentId: true, removedAt: true, headline: true, body: true, author: { select: { username: true, displayName: true } } } }) : null,
  ]);
  // (a post of its own that is still up: a reply is answered under it, not quoted)
  const answering = answered && !answered.parentId && !answered.removedAt
    ? { id: answered.id, summary: answered.headline || excerpt(answered.body, 80), by: answered.author.displayName || (answered.author.username ? `@${answered.author.username}` : "a reporter") }
    : null;
  return <Capture viewerId={viewer.id} homePlace={me?.homeLocation?.name ?? null} places={places.map((place) => place.name)} answering={answering} />;
}
