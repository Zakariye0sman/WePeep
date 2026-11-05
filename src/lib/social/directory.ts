// A local reporter directory (the owner's spec, 29 October 2026: "Local reporter directory: find trusted reporters
// covering your area"): the people who reported from a place, or from places within NEARBY_KM of it, in the last
// DIRECTORY_DAYS, with their records: how many reports there, how many of theirs were verified, their accuracy rate
// (lib/accounts/record.ts counts the same way). Never on the strength of anonymous reports; only people who may be found
// by a search; never anyone blocked either way. Ordered by verified reports, then accuracy, then the latest report:
// trust first, never how much anyone posts or how many follow them.
import { db } from "@/lib/db";
import { accuracyOf } from "@/lib/accounts/record";
import { metresBetween } from "@/lib/posts/capture";
import { NEARBY_KM } from "@/lib/posts/ranking";

export const DIRECTORY_DAYS = 90;
const REPORTS = ["REPORT", "FOOTAGE", "LOCAL_ISSUE"] as const;

export type DirectoryEntry = {
  id: string;
  username: string;
  displayName: string | null;
  avatarId: string | null;
  verifiedAs: string | null;
  reporterType: string | null;
  reportsHere: number;
  verified: number;
  accuracy: number | null;
  latest: Date;
};

/** The places within NEARBY_KM of one (itself first), as Nearby reckons them. */
async function placesAround(place: { id: string; latitude: number | null; longitude: number | null }): Promise<string[]> {
  if (place.latitude === null || place.longitude === null) return [place.id];
  const across = NEARBY_KM / 111;
  const along = NEARBY_KM / (111.32 * Math.max(0.05, Math.cos((place.latitude * Math.PI) / 180)));
  const around = await db.location.findMany({
    where: { latitude: { gte: place.latitude - across, lte: place.latitude + across }, longitude: { gte: place.longitude - along, lte: place.longitude + along } },
    select: { id: true, latitude: true, longitude: true },
    take: 500,
  });
  const near = around.filter((one) => metresBetween({ latitude: place.latitude!, longitude: place.longitude! }, { latitude: one.latitude!, longitude: one.longitude! }) <= NEARBY_KM * 1000).map((one) => one.id);
  return [place.id, ...near.filter((id) => id !== place.id)];
}

/** The reporters covering a place, for `viewerId` (null: someone signed out). */
export async function reportersNear(placeId: string, viewerId: string | null, now = new Date(), take = 50): Promise<DirectoryEntry[]> {
  const place = await db.location.findUnique({ where: { id: placeId }, select: { id: true, latitude: true, longitude: true } });
  if (!place) return [];
  const places = await placesAround(place);
  const since = new Date(now.getTime() - DIRECTORY_DAYS * 86_400_000);
  const reported = await db.post.groupBy({
    by: ["authorId"],
    where: { parentId: null, removedAt: null, anonymous: false, asking: false, type: { in: [...REPORTS] }, locationId: { in: places }, createdAt: { gt: since } },
    _count: { _all: true },
    _max: { createdAt: true },
  });
  if (!reported.length) return [];
  const away = viewerId
    ? new Set((await db.block.findMany({ where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] }, select: { blockerId: true, blockedId: true } })).map((row) => (row.blockerId === viewerId ? row.blockedId : row.blockerId)))
    : new Set<string>();
  const people = await db.user.findMany({
    where: { id: { in: reported.map((row) => row.authorId).filter((id) => !away.has(id)) }, searchable: true, pausedAt: null, username: { not: null } },
    select: { id: true, username: true, displayName: true, avatarId: true, verifiedAs: true, reporterType: true },
  });
  // (their records, everywhere: checked reports and how many were verified, never anonymous ones)
  const labels = await db.post.groupBy({ by: ["authorId", "status"], where: { authorId: { in: people.map((person) => person.id) }, parentId: null, removedAt: null, anonymous: false, status: { not: "UNVERIFIED" } }, _count: { _all: true } });
  const entries = people.map((person): DirectoryEntry => {
    const row = reported.find((one) => one.authorId === person.id)!;
    const count = (status: string) => labels.find((label) => label.authorId === person.id && label.status === status)?._count._all ?? 0;
    const verified = count("VERIFIED");
    return {
      id: person.id,
      username: person.username!,
      displayName: person.displayName,
      avatarId: person.avatarId,
      verifiedAs: person.verifiedAs,
      reporterType: person.reporterType,
      reportsHere: row._count._all,
      verified,
      accuracy: accuracyOf(verified, verified + count("DISPUTED") + count("FALSE")),
      latest: row._max.createdAt ?? since,
    };
  });
  return entries.sort((a, b) => b.verified - a.verified || (b.accuracy ?? -1) - (a.accuracy ?? -1) || b.latest.getTime() - a.latest.getTime()).slice(0, take);
}
