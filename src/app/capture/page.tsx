// The camera: what the app opens on, and what its round button opens (components/capture.tsx). Signed-in people only;
// anyone else is shown the clips, where they can sign in. In the app only: on the website this page says so.
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Capture } from "@/components/capture";
import { db } from "@/lib/db";
import { getViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Record" };
export const dynamic = "force-dynamic";

export default async function CapturePage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/clips");
  const [places, me] = await Promise.all([
    db.location.findMany({ orderBy: { name: "asc" }, take: 200, select: { name: true } }),
    db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { name: true } } } }),
  ]);
  return <Capture viewerId={viewer.id} homePlace={me?.homeLocation?.name ?? null} places={places.map((place) => place.name)} />;
}
