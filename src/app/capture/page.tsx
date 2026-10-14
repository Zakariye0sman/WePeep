// The camera: what the app opens on, for everyone (the owner, 14 October 2026: "the first that pops up should be the
// camera"), and what its round button opens (components/capture.tsx). Someone not signed in sees the camera too, and is
// asked to sign in the moment they go to record. In the app only: on the website this page says so.
import type { Metadata } from "next";

import { Capture } from "@/components/capture";
import { db } from "@/lib/db";
import { getViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Record" };
export const dynamic = "force-dynamic";

export default async function CapturePage() {
  const viewer = await getViewer();
  if (!viewer) return <Capture viewerId={null} homePlace={null} places={[]} />;
  const [places, me] = await Promise.all([
    db.location.findMany({ orderBy: { name: "asc" }, take: 200, select: { name: true } }),
    db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { name: true } } } }),
  ]);
  return <Capture viewerId={viewer.id} homePlace={me?.homeLocation?.name ?? null} places={places.map((place) => place.name)} />;
}
