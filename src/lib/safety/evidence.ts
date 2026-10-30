// A reporter's evidence file for one of their posts (the owner's spec, 29 October 2026: "Evidence export: original
// footage with time, location, Content Credentials and edit history, for legal use"). One file, for the reporter alone:
// the post as it stands and every earlier wording with when it was replaced (and whether as a correction), when it was
// posted and when it happened, where (the place, and the exact position if they shared it), each picture or video's
// fingerprints (as it arrived, and as published), when it was recorded and whether with the app's camera, how near the
// place, what its own Content Credentials said, whether Prosophic signed the published copy, and what was done to it
// (blurring, trimming, edits); its claims with their evidence; its labels and the verifiers' decisions.
//
// The file the reporter recorded is theirs, on their phone: its fingerprint as it arrived (sourceSha256) is here, so the
// two can be shown to be the same. Prosophic keeps only the published copy, with its metadata removed.
import { db } from "@/lib/db";

export const EVIDENCE_FORMAT = 1;

const iso = (date: Date | null | undefined) => (date ? date.toISOString() : null);

/** The evidence file, or null when the post is not theirs (or not there). */
export async function evidenceFile(postId: string, userId: string, origin: string, now = new Date()) {
  const post = await db.post.findUnique({
    where: { id: postId },
    select: {
      id: true,
      authorId: true,
      type: true,
      headline: true,
      body: true,
      createdAt: true,
      editedAt: true,
      eventAt: true,
      status: true,
      stance: true,
      anonymous: true,
      placeShownAt: true,
      removedAt: true,
      removalReason: true,
      preciseLocationOptIn: true,
      preciseLatitude: true,
      preciseLongitude: true,
      preciseLabel: true,
      location: { select: { name: true, latitude: true, longitude: true } },
      revisions: { orderBy: { replacedAt: "asc" }, select: { headline: true, body: true, replacedAt: true, correction: true, note: true } },
      media: {
        orderBy: { createdAt: "asc" },
        select: { id: true, kind: true, status: true, mimeType: true, bytes: true, sha256: true, sourceSha256: true, width: true, height: true, durationSeconds: true, trimmedFrom: true, capturedAt: true, capturedInApp: true, capturedDistance: true, metadataStripped: true, faceBlurApplied: true, edits: true, provenance: true, signedBySite: true, originalAssetId: true, createdAt: true },
      },
      claims: { orderBy: { position: "asc" }, select: { text: true, status: true, evidence: { orderBy: { createdAt: "asc" }, select: { type: true, url: true, title: true, note: true, createdAt: true } } } },
      verifications: { orderBy: { createdAt: "asc" }, select: { verdict: true, kind: true, note: true, sources: true, createdAt: true, withdrawnAt: true } },
    },
  });
  if (!post || post.authorId !== userId) return null;
  return {
    about: "Prosophic evidence file: one post, as Prosophic holds it. Fingerprints are SHA-256 of the file's bytes.",
    format: EVIDENCE_FORMAT,
    madeAt: now.toISOString(),
    post: {
      id: post.id,
      address: `${origin}/post/${post.id}`,
      type: post.type,
      headline: post.headline,
      body: post.body,
      postedAt: iso(post.createdAt),
      happenedAt: iso(post.eventAt),
      lastEditedAt: iso(post.editedAt),
      label: post.status,
      stance: post.stance,
      postedAnonymously: post.anonymous,
      placeShownFrom: iso(post.placeShownAt),
      takenDown: post.removedAt ? { at: iso(post.removedAt), reason: post.removalReason } : null,
      place: post.location ? { name: post.location.name, latitude: post.location.latitude, longitude: post.location.longitude } : null,
      exactPosition: post.preciseLocationOptIn && post.preciseLatitude !== null && post.preciseLongitude !== null ? { latitude: post.preciseLatitude, longitude: post.preciseLongitude, near: post.preciseLabel } : null,
    },
    changeRecord: post.revisions.map((revision) => ({ wordingBefore: { headline: revision.headline, body: revision.body }, replacedAt: iso(revision.replacedAt), correction: revision.correction, note: revision.note })),
    files: post.media.map((file) => ({
      id: file.id,
      kind: file.kind,
      published: file.status === "READY" ? `${origin}/media/${file.id}` : null,
      mimeType: file.mimeType,
      bytes: file.bytes,
      fingerprintAsArrived: file.sourceSha256,
      fingerprintAsPublished: file.sha256,
      width: file.width,
      height: file.height,
      seconds: file.durationSeconds,
      trimmedFromSeconds: file.trimmedFrom,
      recordedAt: iso(file.capturedAt),
      recordedWithTheAppsCamera: file.capturedInApp,
      metresFromThePlace: file.capturedDistance,
      contentCredentialsAsArrived: file.provenance,
      publishedCopySignedByProsophic: file.signedBySite,
      metadataRemoved: file.metadataStripped,
      facesBlurred: file.faceBlurApplied,
      edits: file.edits,
      aCopyOfAnEarlierFile: Boolean(file.originalAssetId),
      uploadedAt: iso(file.createdAt),
    })),
    claims: post.claims.map((claim) => ({ text: claim.text, badge: claim.status, evidence: claim.evidence.map((item) => ({ type: item.type, url: item.url, title: item.title, note: item.note, addedAt: iso(item.createdAt) })) })),
    verifierDecisions: post.verifications.map((decision) => ({ label: decision.verdict, as: decision.kind, note: decision.note, sources: decision.sources, at: iso(decision.createdAt), withdrawnAt: iso(decision.withdrawnAt) })),
  };
}
