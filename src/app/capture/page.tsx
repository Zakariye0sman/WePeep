// The camera: what the app's round button opens (components/camera/capture.tsx). Someone not signed in sees the camera too,
// and is asked to sign in the moment they go to record. In the app only: on the website this page says so. (The app
// opens on Home: the owner, 14 October 2026, "it shouldnt be camera first".) `?answer=<post>`: the clip is made to
// answer that post ("Respond with footage", on each clip in the feed and on a post's page), and quotes it. `?story=1`: what is taken is added
// to the person's story (from the Inbox); `?duet=<story>`: a story of their own answering that one, side by side.
import type { Metadata } from "next";

import { Capture } from "@/components/camera/capture";
import { db } from "@/lib/db";
import { asPlaceDelay, shownName } from "@/lib/posts/anonymous";
import { excerpt } from "@/lib/site/format";
import { getViewer } from "@/lib/accounts/session";
import { storyToAnswer } from "@/lib/stories";

export const metadata: Metadata = { title: "Record" };
export const dynamic = "force-dynamic";

export default async function CapturePage({ searchParams }: PageProps<"/capture">) {
  const viewer = await getViewer();
  if (!viewer) return <Capture viewerId={null} homePlace={null} places={[]} />;
  const query = await searchParams;
  const asked = query.answer;
  const duet = typeof query.duet === "string" && query.duet.length <= 64 ? await storyToAnswer(viewer.id, query.duet) : null;
  const [places, me, answered] = await Promise.all([
    db.location.findMany({ orderBy: { name: "asc" }, take: 200, select: { name: true } }),
    db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { name: true } }, anonymousByDefault: true, placeDelayMinutes: true } }),
    typeof asked === "string" ? db.post.findUnique({ where: { id: asked }, select: { id: true, parentId: true, removedAt: true, headline: true, body: true, anonymous: true, author: { select: { username: true, displayName: true } } } }) : null,
  ]);
  // (a post of its own that is still up: a reply is answered under it, not quoted)
  const answering = answered && !answered.parentId && !answered.removedAt
    ? { id: answered.id, summary: answered.headline || excerpt(answered.body, 80), by: shownName(answered, "a reporter") }
    : null;
  return <Capture viewerId={viewer.id} homePlace={me?.homeLocation?.name ?? null} places={places.map((place) => place.name)} answering={answering} story={query.story === "1"} duet={duet} safety={{ anonymous: Boolean(me?.anonymousByDefault), placeDelay: asPlaceDelay(me?.placeDelayMinutes) }} />;
}
