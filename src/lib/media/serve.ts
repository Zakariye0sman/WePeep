// Who may be shown an uploaded file. A file is public once it is part of a post (or cited as evidence) that has not
// been taken down, or is someone's profile or cover picture; before that, only the person who uploaded it can see it (and
// a moderator looking at a reported message, and the people a photo was sent to). One place decides, for the file itself (app/media/[id]) and for the
// small picture of it (app/media/[id]/small).
import { keptForChildSafety } from "@/lib/safety/child-safety";
import { db } from "@/lib/db";
import { mayViewMessagePhoto } from "@/lib/messages";
import { getViewer } from "@/lib/accounts/session";

export type ServedMedia = { storageKey: string; mimeType: string; kind: "IMAGE" | "VIDEO" | "DOCUMENT" | "AUDIO"; published: boolean };

/** The file with this id, if the person asking may see it. Null: there is none, it is not ready, or it is not theirs to see. */
export async function mediaFor(id: string): Promise<ServedMedia | null> {
  const asset = await db.mediaAsset.findUnique({
    where: { id },
    select: {
      status: true,
      storageKey: true,
      mimeType: true,
      kind: true,
      uploaderId: true,
      avatarOf: { select: { id: true } },
      coverOf: { select: { id: true } },
      post: { select: { removedAt: true } },
      evidence: { select: { claim: { select: { post: { select: { removedAt: true } } } } }, take: 5 },
      counterEvidence: { select: { claim: { select: { post: { select: { removedAt: true } } } } }, take: 5 },
    },
  });
  if (!asset || asset.status !== "READY") return null;
  const published =
    Boolean(asset.avatarOf) || Boolean(asset.coverOf) || Boolean(asset.post && !asset.post.removedAt) || [...asset.evidence, ...asset.counterEvidence].some((cited) => !cited.claim.post.removedAt);
  if (!published) {
    // (a file kept for a child-safety report is served to nobody, its uploader least of all: lib/safety/child-safety.ts)
    if ((await keptForChildSafety([asset.storageKey])).size > 0) return null;
    const viewer = await getViewer();
    const moderatorLooking = viewer && (viewer.role === "MODERATOR" || viewer.role === "ADMIN") && (await db.flag.count({ where: { status: "OPEN", message: { mediaId: id } } })) > 0;
    if (!viewer || (viewer.id !== asset.uploaderId && !moderatorLooking && !(await mayViewMessagePhoto(viewer.id, id)))) return null;
  }
  return { storageKey: asset.storageKey, mimeType: asset.mimeType, kind: asset.kind, published };
}
