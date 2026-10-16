// Taking in an upload: the file is rewritten without its metadata (process.ts), stored, and recorded. Nothing is kept
// of the file as it arrived, and its original name is not stored either (file names often carry a person's name).
// A video with faces to blur is not shown until the blurred copy has been made and the unblurred one deleted.
// Either side of the rewriting, the file's Content Credentials (provenance.ts): what the original's said is read and
// recorded before they are removed, and the copy that is published is signed as Prosophic's.
import { createHash, randomUUID } from "node:crypto";

import sharp from "sharp";

import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs/queue";
import { BLUR_JOB, BLUR_MAX_SECONDS, blurVideo, readBlurBoxes, type BlurBox } from "@/lib/media/blur-video";
import { MediaError, processUpload, sniff, type Processed } from "@/lib/media/process";
import { readProvenance, signPublished, type Provenance } from "@/lib/media/provenance";
import type { EditKind } from "@/lib/picture-edits";
import { getStorage } from "@/lib/storage";

/** Uploads one person may make in an hour. */
export const UPLOADS_PER_HOUR = 40;
export const ALT_TEXT_MAX = 500;

/**
 * When a photo says it was taken, from its EXIF data. This is the one thing read from a file's metadata before the
 * metadata is removed, because a report states when its footage was taken. Null when the photo does not say.
 */
export async function capturedAtOf(input: Buffer): Promise<Date | null> {
  try {
    const exif = (await sharp(input).metadata()).exif;
    if (!exif) return null;
    // EXIF dates are plain text, "YYYY:MM:DD HH:MM:SS"; a photo's own time is the earliest of them.
    const dates = [...exif.toString("latin1").matchAll(/(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/g)]
      .map((match) => new Date(Date.UTC(+match[1], +match[2] - 1, +match[3], +match[4], +match[5], +match[6])))
      .filter((date) => !Number.isNaN(date.getTime()) && date.getUTCFullYear() >= 1990 && date.getTime() <= Date.now() + 86_400_000);
    return dates.length ? new Date(Math.min(...dates.map((date) => date.getTime()))) : null;
  } catch {
    return null;
  }
}

export type SavedUpload = { id: string; kind: "IMAGE" | "VIDEO" | "DOCUMENT" | "AUDIO"; status: "READY" | "PROCESSING"; mimeType: string; width: number | null; height: number | null };

/**
 * The upload a person's device sent under this key, if it reached the site and is still good (not one whose faces
 * could not be blurred). A device asks this before it sends a file a second time (lib/outbox/send.ts): an upload cut
 * short on the device's side has often arrived all the same.
 */
export async function uploadByKey(uploaderId: string, clientKey: string): Promise<SavedUpload | null> {
  const row = await db.mediaAsset.findFirst({
    where: { uploaderId, clientKey, status: { in: ["READY", "PROCESSING"] } },
    orderBy: { createdAt: "asc" },
    select: { id: true, kind: true, status: true, mimeType: true, width: true, height: true },
  });
  return row ? { ...row, status: row.status === "READY" ? "READY" : "PROCESSING" } : null;
}

const storageKeyFor = (extension: string, now = new Date()) =>
  `media/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID().replace(/-/g, "")}.${extension}`;

/**
 * Stores an upload. `faceBlurApplied`: a photo whose faces were blurred in the browser. `blurBoxes`: the areas of a
 * video to blur; the video is then PROCESSING, not shown, until the background job has made the blurred copy.
 * `clientKey`: the key the person's device made for this file; sent again under the same key, it is the upload
 * already here, and nothing is stored a second time.
 */
export async function saveUpload(uploaderId: string, input: Buffer, options: { altText?: string; faceBlurApplied?: boolean; blurBoxes?: BlurBox[]; clientKey?: string; edits?: readonly EditKind[] | null } = {}): Promise<SavedUpload> {
  const already = options.clientKey ? await uploadByKey(uploaderId, options.clientKey) : null;
  if (already) return already;
  const recent = await db.mediaAsset.count({ where: { uploaderId, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } } });
  if (recent >= UPLOADS_PER_HOUR) throw new MediaError("You have uploaded a lot in the last hour. Please try again a little later.");

  const blurring = Boolean(options.blurBoxes?.length);
  if (blurring && sniff(input)?.kind !== "VIDEO") throw new MediaError("Only a video's faces are blurred after upload; a photo's are blurred on your device.");
  const arrived = sniff(input);
  const capturedAt = arrived?.kind === "IMAGE" ? await capturedAtOf(input) : null;
  // (read before the file is rewritten: rewriting removes its credentials with the rest of its metadata)
  const provenance = arrived ? await readProvenance(input, arrived.mimeType) : null;
  const processed = await processUpload(input);
  // (only a picture is edited on a device: lib/picture-edits.ts)
  const edits = processed.kind === "IMAGE" && options.edits?.length ? options.edits : null;
  if (blurring && (processed.durationSeconds ?? 0) > BLUR_MAX_SECONDS + 1) {
    throw new MediaError(`Faces can be blurred in videos up to ${BLUR_MAX_SECONDS / 60} minutes long. Trim the video, or upload it without blurring.`);
  }
  // A video waiting to be blurred is not what will be published: the blurred copy is signed when it is made.
  const published = blurring
    ? { data: processed.data, signed: false }
    : await signPublished(processed.data, processed.mimeType, {
        rewritten: processed.kind === "VIDEO" || processed.kind === "AUDIO" ? "repackaged" : "re-encoded",
        facesBlurred: Boolean(options.faceBlurApplied),
        edits,
        original: provenance,
      });
  const storageKey = storageKeyFor(processed.extension);
  await getStorage().put(storageKey, published.data, processed.mimeType);
  try {
    const row = await db.mediaAsset.create({
      data: {
        uploaderId,
        kind: processed.kind,
        status: blurring ? "PROCESSING" : "READY",
        storageKey,
        mimeType: processed.mimeType,
        bytes: published.data.length,
        sha256: createHash("sha256").update(published.data).digest("hex"),
        provenance: provenance ?? undefined,
        signedBySite: published.signed,
        width: processed.width,
        height: processed.height,
        durationSeconds: processed.durationSeconds,
        capturedAt,
        altText: options.altText?.trim().slice(0, ALT_TEXT_MAX) || null,
        metadataStripped: true,
        faceBlurRequested: blurring || Boolean(options.faceBlurApplied),
        faceBlurApplied: !blurring && Boolean(options.faceBlurApplied),
        edits: edits ? edits.join(",") : null,
        clientKey: options.clientKey ?? null,
      },
      select: { id: true, kind: true, mimeType: true, width: true, height: true },
    });
    if (blurring) {
      try {
        await enqueue(BLUR_JOB, { mediaId: row.id, boxes: options.blurBoxes }, { dedupeKey: row.id });
      } catch (error) {
        await db.mediaAsset.delete({ where: { id: row.id } });
        throw error;
      }
    }
    return { ...row, status: blurring ? "PROCESSING" : "READY" };
  } catch (error) {
    await getStorage().delete(storageKey);   // (no row, so no file left behind)
    throw error;
  }
}

/**
 * The background job for a video with faces to blur: makes the blurred copy, puts it in the unblurred one's place, and
 * deletes the unblurred one. If it cannot be blurred, the video is deleted and marked FAILED (the reporter is told and
 * can try again): it is never shown unblurred instead.
 */
export async function blurQueuedVideo(mediaId: string, rawBoxes: unknown, blur: (input: Buffer, boxes: BlurBox[]) => Promise<Processed> = blurVideo): Promise<void> {
  const asset = await db.mediaAsset.findUnique({ where: { id: mediaId }, select: { status: true, storageKey: true, provenance: true } });
  if (!asset || asset.status !== "PROCESSING") return;   // deleted meanwhile, or done already
  const storage = getStorage();
  const fail = async () => {
    await storage.delete(asset.storageKey);
    await db.mediaAsset.updateMany({ where: { id: mediaId, status: "PROCESSING" }, data: { status: "FAILED" } });
  };
  const boxes = readBlurBoxes(rawBoxes);
  const original = boxes ? await storage.get(asset.storageKey) : null;
  if (!boxes || !original) return fail();
  let blurred: Processed;
  try {
    blurred = await blur(original, boxes);
  } catch (error) {
    console.error("[media] a video could not be blurred", error instanceof Error ? error.message : error);
    return fail();
  }
  const published = await signPublished(blurred.data, blurred.mimeType, {
    rewritten: "re-encoded",
    facesBlurred: true,
    original: (asset.provenance as Provenance | null) ?? null,
  });
  const storageKey = storageKeyFor(blurred.extension);
  await storage.put(storageKey, published.data, blurred.mimeType);
  try {
    const swapped = await db.mediaAsset.updateMany({
      where: { id: mediaId, status: "PROCESSING" },
      data: {
        status: "READY",
        storageKey,
        mimeType: blurred.mimeType,
        bytes: published.data.length,
        sha256: createHash("sha256").update(published.data).digest("hex"),
        signedBySite: published.signed,
        width: blurred.width,
        height: blurred.height,
        durationSeconds: blurred.durationSeconds,
        faceBlurApplied: true,
      },
    });
    if (swapped.count === 0) {
      await storage.delete(storageKey);   // deleted while it was being blurred
      return;
    }
  } catch (error) {
    await storage.delete(storageKey);
    throw error;
  }
  await storage.delete(asset.storageKey);   // the unblurred copy
}

/**
 * Which part of a file a browser asked for ("Range: bytes=0-1023"), so video can be played and scrubbed. Null when it
 * asked for the whole file; "unsatisfiable" when the range is outside the file.
 */
export function parseRange(header: string | null, size: number): { start: number; end: number } | "unsatisfiable" | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return null;
  let start: number, end: number;
  if (!match[1]) {
    start = Math.max(0, size - Number(match[2]));   // the last N bytes
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  }
  if (start >= size || start > end) return "unsatisfiable";
  return { start, end };
}
