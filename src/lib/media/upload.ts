// Taking in an upload: the file is rewritten without its metadata (process.ts), stored, and recorded. Nothing is kept
// of the file as it arrived, and its original name is not stored either (file names often carry a person's name).
// A video with faces to blur is not shown until the blurred copy has been made and the unblurred one deleted; nor is
// one to trim, or to take the sound off, until that copy has been made and the whole one deleted.
// Either side of the rewriting, the file's Content Credentials (provenance.ts): what the original's said is read and
// recorded before they are removed, and the copy that is published is signed as Prosophic's.
import { createHash, randomUUID } from "node:crypto";

import sharp from "sharp";

import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { wordsWithin, type VideoWord } from "@/lib/media/video-words";
import { joinTakes } from "@/lib/media/join-takes";
import { enqueue } from "@/lib/jobs/queue";
import { BLUR_JOB, BLUR_MAX_SECONDS, editVideo, readBlurBoxes, type BlurBox, type VideoPlan } from "@/lib/media/blur-video";
import { MediaError, processUpload, sniff, type Processed } from "@/lib/media/process";
import { readProvenance, signPublished, type Provenance } from "@/lib/media/provenance";
import { LIMITS } from "@/lib/posts/input";
import type { EditKind } from "@/lib/media/picture-edits";
import { TAKES_MAX, TRIM_SHORTEST, VIDEO_EDIT_MAX_SECONDS, readTrim, videoEditKinds, type Trim, type VideoEdits } from "@/lib/media/video-edits";
import { getStorage } from "@/lib/storage";

/** Uploads one person may make in an hour. */
export const UPLOADS_PER_HOUR = 40;
/** How long a picture's or a video's description may be (its "alt text", for people who cannot see it). */
export const ALT_TEXT_MAX = LIMITS.altText;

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
 * already here, and nothing is stored a second time. `videoEdits`: the part of a video to keep, and whether its sound
 * is taken off; it is PROCESSING too until that copy is made.
 */
export async function saveUpload(uploaderId: string, input: Buffer, options: { altText?: string; faceBlurApplied?: boolean; blurBoxes?: BlurBox[]; clientKey?: string; edits?: readonly EditKind[] | null; videoEdits?: VideoEdits | null; words?: VideoWord[] | null; takes?: Buffer[] } = {}): Promise<SavedUpload> {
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
  if (options.videoEdits && processed.kind !== "VIDEO") throw new MediaError("Only a video can be trimmed, or have its sound taken off.");
  // (the takes after the first, each checked and stripped as any upload, to be joined to it: lib/media/join-takes.ts)
  const extra = options.takes ?? [];
  if (extra.length && processed.kind !== "VIDEO") throw new MediaError("Only videos can be joined.");
  if (extra.length + 1 > TAKES_MAX) throw new MediaError(`Up to ${TAKES_MAX} takes can be joined.`);
  const takes: Processed[] = [];
  for (const take of extra) takes.push(await processUpload(take));
  if (takes.some((take) => take.kind !== "VIDEO")) throw new MediaError("Only videos can be joined.");
  const total = takes.reduce((sum, take) => sum + (take.durationSeconds ?? 0), processed.durationSeconds ?? 0);
  const length = takes.length ? total : processed.durationSeconds;
  const trim = processed.kind === "VIDEO" ? trimWithin(options.videoEdits?.trim ?? null, length) : null;
  const mute = processed.kind === "VIDEO" && options.videoEdits?.mute === true;
  // (a picture is edited on a device, lib/media/picture-edits.ts; a video says what the site is asked to do to it)
  const edits = processed.kind === "IMAGE" ? (options.edits?.length ? options.edits : null) : trim || mute || takes.length ? videoEditKinds({ trim, mute }, takes.length > 0) : null;
  const kept = trim ? trim.end - trim.start : (length ?? 0);
  if (takes.length && kept > VIDEO_EDIT_MAX_SECONDS + 1) throw new MediaError(`Joined, the takes can be up to ${VIDEO_EDIT_MAX_SECONDS / 60} minutes long.`);
  if (blurring && kept > BLUR_MAX_SECONDS + 1) {
    throw new MediaError(`Faces can be blurred in videos up to ${BLUR_MAX_SECONDS / 60} minutes long. Trim it to ${BLUR_MAX_SECONDS / 60} minutes or less, or upload it without blurring.`);
  }
  if (trim && kept > VIDEO_EDIT_MAX_SECONDS + 1) throw new MediaError(`A trimmed video can be up to ${VIDEO_EDIT_MAX_SECONDS / 60} minutes long: keep a shorter part.`);
  const making = blurring || Boolean(trim) || mute || takes.length > 0;
  // A video waiting to be made again is not what will be published: the new copy is signed when it is made.
  const published = making
    ? { data: processed.data, signed: false }
    : await signPublished(processed.data, processed.mimeType, {
        rewritten: processed.kind === "VIDEO" || processed.kind === "AUDIO" ? "repackaged" : "re-encoded",
        facesBlurred: Boolean(options.faceBlurApplied),
        edits,
        original: provenance,
      });
  const storageKey = storageKeyFor(processed.extension);
  await getStorage().put(storageKey, published.data, processed.mimeType);
  // (the other takes, kept until they are joined to it)
  const takeKeys: string[] = [];
  for (const take of takes) {
    const key = storageKeyFor(take.extension);
    await getStorage().put(key, take.data, take.mimeType);
    takeKeys.push(key);
  }
  try {
    const row = await db.mediaAsset.create({
      data: {
        uploaderId,
        kind: processed.kind,
        status: making ? "PROCESSING" : "READY",
        storageKey,
        mimeType: processed.mimeType,
        bytes: published.data.length,
        sha256: createHash("sha256").update(published.data).digest("hex"),
        sourceSha256: createHash("sha256").update(input).digest("hex"),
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
        trimmedFrom: trim ? length : null,
        // (words on a video, moved to the part kept: lib/media/video-words.ts)
        words: processed.kind === "VIDEO" ? (wordsWithin(options.words ?? null, trim, length) ?? undefined) : undefined,
        clientKey: options.clientKey ?? null,
      },
      select: { id: true, kind: true, mimeType: true, width: true, height: true },
    });
    if (making) {
      try {
        await enqueue(BLUR_JOB, { mediaId: row.id, ...(blurring ? { boxes: options.blurBoxes } : {}), ...(trim ? { trim } : {}), ...(mute ? { mute: true } : {}), ...(takeKeys.length ? { takes: takeKeys } : {}) }, { dedupeKey: row.id });
      } catch (error) {
        await db.mediaAsset.delete({ where: { id: row.id } });
        throw error;
      }
    }
    return { ...row, status: making ? "PROCESSING" : "READY" };
  } catch (error) {
    // (no row, so no file left behind)
    for (const key of [storageKey, ...takeKeys]) await getStorage().delete(key);
    throw error;
  }
}

/**
 * The part of a video kept, within the video: null when it is all of it. Throws MediaError when it is outside it, or
 * too short.
 */
function trimWithin(trim: Trim | null, duration: number | null): Trim | null {
  if (!trim) return null;
  if (!duration) return trim;   // (a length ffmpeg could not tell: the part as asked)
  if (trim.start >= duration - TRIM_SHORTEST / 2) throw new MediaError("That part is after the video ends. Trim it again.");
  const end = Math.min(trim.end, duration);
  if (end - trim.start < TRIM_SHORTEST - 0.05) throw new MediaError(`Keep ${TRIM_SHORTEST} second of the video at least.`);
  return trim.start <= 0.05 && end >= duration - 0.05 ? null : { start: trim.start, end };
}

/**
 * The background job for a video to blur, trim or take the sound off (each as the upload asked, in its payload):
 * makes that copy, puts it in the place of the one that arrived, and deletes that one. If it cannot be made, or what
 * was asked cannot be read, the video is deleted and marked FAILED (the reporter is told and can try again): it is
 * never shown unblurred, whole or with its sound instead.
 */
export async function editQueuedVideo(mediaId: string, payload: Record<string, unknown>, make: (input: Buffer, plan: VideoPlan) => Promise<Processed> = editVideo, join: (inputs: Buffer[]) => Promise<Processed> = joinTakes): Promise<void> {
  const asset = await db.mediaAsset.findUnique({ where: { id: mediaId }, select: { status: true, storageKey: true, provenance: true } });
  if (!asset || asset.status !== "PROCESSING") return;   // deleted meanwhile, or done already
  const storage = getStorage();
  // (the takes to join to it, if there are: lib/media/join-takes.ts)
  const takeKeys = Array.isArray(payload.takes) ? payload.takes.filter((key): key is string => typeof key === "string") : [];
  const fail = async () => {
    for (const key of [asset.storageKey, ...takeKeys]) await storage.delete(key);
    await db.mediaAsset.updateMany({ where: { id: mediaId, status: "PROCESSING" }, data: { status: "FAILED" } });
  };
  // (each thing asked must have arrived whole)
  const boxes = payload.boxes === undefined ? null : readBlurBoxes(payload.boxes);
  const trim = payload.trim === undefined ? null : readTrim(payload.trim);
  const mute = payload.mute === true;
  if ((payload.boxes !== undefined && !boxes) || (payload.trim !== undefined && !trim) || (!boxes && !trim && !mute && !takeKeys.length)) return fail();
  const original = await storage.get(asset.storageKey);
  const takes = await Promise.all(takeKeys.map((key) => storage.get(key)));
  if (!original || takes.some((take) => !take)) return fail();
  let made: Processed;
  try {
    // (the takes joined first, in the order taken; then blurred, trimmed or silenced as asked)
    const joined = takeKeys.length ? await join([original, ...(takes as Buffer[])]) : null;
    made = boxes || trim || mute ? await make(joined?.data ?? original, { boxes, trim, mute }) : joined!;
  } catch (error) {
    console.error("[media] a video could not be made again", error instanceof Error ? error.message : error);
    return fail();
  }
  const published = await signPublished(made.data, made.mimeType, {
    rewritten: boxes || trim || takeKeys.length ? "re-encoded" : "repackaged",
    facesBlurred: Boolean(boxes),
    edits: videoEditKinds({ trim, mute }, takeKeys.length > 0),
    original: (asset.provenance as Provenance | null) ?? null,
  });
  const storageKey = storageKeyFor(made.extension);
  await storage.put(storageKey, published.data, made.mimeType);
  try {
    const swapped = await db.mediaAsset.updateMany({
      where: { id: mediaId, status: "PROCESSING" },
      data: {
        status: "READY",
        storageKey,
        mimeType: made.mimeType,
        bytes: published.data.length,
        sha256: createHash("sha256").update(published.data).digest("hex"),
        signedBySite: published.signed,
        width: made.width,
        height: made.height,
        durationSeconds: made.durationSeconds,
        faceBlurApplied: Boolean(boxes),
      },
    });
    if (swapped.count === 0) {
      await storage.delete(storageKey);   // deleted while it was being made
      return;
    }
  } catch (error) {
    await storage.delete(storageKey);
    throw error;
  }
  // the copies that arrived: unblurred, whole, with its sound, or the takes apart
  for (const key of [asset.storageKey, ...takeKeys]) await storage.delete(key);
}

/** A video with faces to blur (the job before it could trim): editQueuedVideo with these areas alone. */
export function blurQueuedVideo(mediaId: string, rawBoxes: unknown, blur?: (input: Buffer, boxes: BlurBox[]) => Promise<Processed>): Promise<void> {
  return editQueuedVideo(mediaId, { boxes: rawBoxes }, blur ? (input, plan) => blur(input, plan.boxes ?? []) : undefined);
}

/**
 * The description of a picture or a video (for people who cannot see it: read out by screen readers, and shown under it
 * on its post), set by the person who uploaded it while the post it is for is written. Empty: none. False: it is not
 * theirs, or it is in a post already.
 */
export async function describeUpload(uploaderId: string, mediaId: string, altText: string): Promise<boolean> {
  const text = altText.replace(/\s+/g, " ").trim().slice(0, ALT_TEXT_MAX) || null;
  const changed = await db.mediaAsset.updateMany({ where: { id: mediaId, uploaderId, postId: null, kind: { in: ["IMAGE", "VIDEO"] } }, data: { altText: text } });
  return changed.count > 0;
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

/**
 * A copy of an upload, made this person's: a message forwarded (lib/messages/index.ts), so that each conversation keeps its
 * own file, which goes when its message goes. The same bytes under a new key, with what was said of them (their kind
 * and size, their credentials as read, whether faces were blurred, how they were edited, their description).
 */
export async function copyUpload(userId: string, mediaId: string): Promise<string> {
  const asset = await db.mediaAsset.findUnique({ where: { id: mediaId } });
  if (!asset || asset.status !== "READY") throw new MediaError("That file is not there any more.");
  const storage = getStorage();
  const data = await storage.get(asset.storageKey);
  if (!data) throw new MediaError("That file is not there any more.");
  const storageKey = storageKeyFor(asset.storageKey.split(".").pop() || "bin");
  await storage.put(storageKey, data, asset.mimeType);
  try {
    const copy = await db.mediaAsset.create({
      data: {
        uploaderId: userId,
        storageKey,
        kind: asset.kind,
        status: "READY",
        originalName: asset.originalName,
        mimeType: asset.mimeType,
        bytes: asset.bytes,
        sha256: asset.sha256,
        sourceSha256: asset.sourceSha256,
        width: asset.width,
        height: asset.height,
        durationSeconds: asset.durationSeconds,
        capturedAt: asset.capturedAt,
        altText: asset.altText,
        metadataStripped: asset.metadataStripped,
        faceBlurRequested: asset.faceBlurRequested,
        faceBlurApplied: asset.faceBlurApplied,
        provenance: asset.provenance === null ? undefined : (asset.provenance as Prisma.InputJsonValue),
        signedBySite: asset.signedBySite,
        edits: asset.edits,
        trimmedFrom: asset.trimmedFrom,
      },
      select: { id: true },
    });
    return copy.id;
  } catch (error) {
    await storage.delete(storageKey).catch(() => undefined);
    throw error;
  }
}
