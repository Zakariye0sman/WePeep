// Taking in an upload: the file is rewritten without its metadata (process.ts), stored, and recorded. Nothing is kept
// of the file as it arrived, and its original name is not stored either (file names often carry a person's name).
import { createHash, randomUUID } from "node:crypto";

import sharp from "sharp";

import { db } from "@/lib/db";
import { MediaError, processUpload, sniff } from "@/lib/media/process";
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

export type SavedUpload = { id: string; kind: "IMAGE" | "VIDEO" | "DOCUMENT"; mimeType: string; width: number | null; height: number | null };

export async function saveUpload(uploaderId: string, input: Buffer, options: { altText?: string; faceBlurApplied?: boolean } = {}): Promise<SavedUpload> {
  const recent = await db.mediaAsset.count({ where: { uploaderId, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } } });
  if (recent >= UPLOADS_PER_HOUR) throw new MediaError("You have uploaded a lot in the last hour. Please try again a little later.");

  const capturedAt = sniff(input)?.kind === "IMAGE" ? await capturedAtOf(input) : null;
  const processed = await processUpload(input);
  const now = new Date();
  const storageKey = `media/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID().replace(/-/g, "")}.${processed.extension}`;
  await getStorage().put(storageKey, processed.data, processed.mimeType);
  try {
    const row = await db.mediaAsset.create({
      data: {
        uploaderId,
        kind: processed.kind,
        status: "READY",
        storageKey,
        mimeType: processed.mimeType,
        bytes: processed.data.length,
        sha256: createHash("sha256").update(processed.data).digest("hex"),
        width: processed.width,
        height: processed.height,
        durationSeconds: processed.durationSeconds,
        capturedAt,
        altText: options.altText?.trim().slice(0, ALT_TEXT_MAX) || null,
        metadataStripped: true,
        faceBlurRequested: Boolean(options.faceBlurApplied),
        faceBlurApplied: Boolean(options.faceBlurApplied),
      },
      select: { id: true, kind: true, mimeType: true, width: true, height: true },
    });
    return row;
  } catch (error) {
    await getStorage().delete(storageKey);   // (no row, so no file left behind)
    throw error;
  }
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
