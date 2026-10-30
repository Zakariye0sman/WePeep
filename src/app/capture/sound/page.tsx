// A report in sound alone, from the camera's "Sound only" (components/camera/sound-report.tsx): for when filming is not
// safe. In the app only, as the camera is.
import type { Metadata } from "next";

import { SoundReport } from "@/components/camera/sound-report";
import { db } from "@/lib/db";
import { asPlaceDelay } from "@/lib/posts/anonymous";
import { getViewer } from "@/lib/accounts/session";

export const metadata: Metadata = { title: "Sound only" };
export const dynamic = "force-dynamic";

export default async function SoundPage() {
  const viewer = await getViewer();
  if (!viewer) return <SoundReport viewerId={null} homePlace={null} places={[]} safety={{ anonymous: false, placeDelay: 0 }} />;
  const [places, me] = await Promise.all([
    db.location.findMany({ orderBy: { name: "asc" }, take: 200, select: { name: true } }),
    db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { name: true } }, anonymousByDefault: true, placeDelayMinutes: true } }),
  ]);
  return <SoundReport viewerId={viewer.id} homePlace={me?.homeLocation?.name ?? null} places={places.map((place) => place.name)} safety={{ anonymous: Boolean(me?.anonymousByDefault), placeDelay: asPlaceDelay(me?.placeDelayMinutes) }} />;
}
