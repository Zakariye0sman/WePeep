// Footage posted again, cut or re-encoded (the owner's spec, 29 October 2026: "Stolen footage detection: flag re-uploads
// of someone else's video and credit the original reporter"). lib/media/originals.ts knows the very same file, and says
// so by itself. This knows what only looks like an earlier file, by a fingerprint of what the pictures look like, so a
// moderator decides: two reporters filming the same fire can look alike, and "First posted by" on an honest reporter's
// own footage would call them a thief. Nothing shows on a post until a moderator confirms it, and that can be undone.
//
// The fingerprint is 64 bits for a picture, and for each second of a video's first two minutes, made from the file as
// published: it is never made from what a reporter blurred out, and it cannot be turned back into a picture. A file is
// compared with other people's only, so one person's anonymous and public posts are never tied together.
import sharp from "sharp";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { db } from "@/lib/db";
import { runFfmpeg, sniff } from "@/lib/media/process";
import { notify } from "@/lib/notifications";
import { hideWhoAndWhere } from "@/lib/posts/anonymous";
import { getStorage } from "@/lib/storage";

/**
 * How many of the 64 bits two pictures may differ by and still look the same. Measured on 40 pictures saved smaller and
 * worse: copies drifted by 6 at the median and 11 at most, and unrelated pictures were never closer than 15 (32 at the
 * median). A false match costs a moderator a moment; a missed one is what this is here to stop.
 */
export const BITS_APART = 12;
/** One picture a second, for at most this many. */
export const FRAMES_MAX = 120;
/** How many of a video's pictures must look the same, and what share of the shorter file's. */
export const MATCHED_FRAMES = 3;
export const MATCHED_SHARE = 0.3;
/** Files fingerprinted each hour by the sweep: those still being edited when posted, and those from before this. */
const SWEEP_AT_ONCE = 20;
const WIDE = 9;
const HIGH = 8;
/** A picture with less than this between its lightest and darkest parts says nothing: a black frame, a blank wall. */
const FLAT = 12;
const TIME_LIMIT_MS = 60_000;

/** A picture, 9 by 8 grey squares, as 64 bits: whether each square is lighter than the next along its row. */
export function hashOf(pixels: Uint8Array): bigint | null {
  if (pixels.length !== WIDE * HIGH) return null;
  if (Math.max(...pixels) - Math.min(...pixels) < FLAT) return null;
  let bits = "";
  for (let row = 0; row < HIGH; row += 1) {
    for (let column = 0; column < WIDE - 1; column += 1) bits += pixels[row * WIDE + column] > pixels[row * WIDE + column + 1] ? "1" : "0";
  }
  return BigInt.asIntN(64, BigInt(`0b${bits}`));
}

/** Whether two files look like the same footage, from how many pictures matched. Pure, for the tests. */
export function sameFootage(matched: number, ours: number, theirs: number): boolean {
  const shorter = Math.min(ours, theirs);
  return shorter > 0 && matched >= Math.min(MATCHED_FRAMES, shorter) && matched / shorter >= MATCHED_SHARE;
}

/** A stored picture, as its grey squares. */
async function squaresOfPicture(file: Buffer): Promise<Uint8Array[]> {
  const squares = await sharp(file, { failOn: "none", limitInputPixels: 100_000_000 }).rotate().flatten({ background: "#ffffff" }).greyscale().resize(WIDE, HIGH, { fit: "fill" }).extractChannel(0).raw().toBuffer();
  return [new Uint8Array(squares)];
}

/** A stored video, as the grey squares of each second. */
async function squaresOfVideo(file: Buffer): Promise<Uint8Array[]> {
  const sniffed = sniff(file);
  if (sniffed?.kind !== "VIDEO") return [];
  const work = await mkdtemp(path.join(tmpdir(), "prosophic-frames-"));
  const source = path.join(work, `in.${sniffed.extension}`);
  const target = path.join(work, "out.raw");
  try {
    await writeFile(source, file);
    const result = await runFfmpeg(
      ["-hide_banner", "-nostdin", "-y", "-i", source, "-map", "0:v:0", "-vf", `fps=1,scale=${WIDE}:${HIGH}:flags=area,format=gray`, "-frames:v", String(FRAMES_MAX), "-f", "rawvideo", target],
      { timeoutMs: TIME_LIMIT_MS },
    );
    if (result.code !== 0) return [];
    const raw = await readFile(target);
    const size = WIDE * HIGH;
    return Array.from({ length: Math.floor(raw.length / size) }, (_, index) => new Uint8Array(raw.subarray(index * size, (index + 1) * size)));
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** A file's fingerprint: each picture that says something, the same picture twice running only once. */
async function fingerprintOf(kind: string, file: Buffer): Promise<{ position: number; hash: bigint }[]> {
  const squares = await (kind === "VIDEO" ? squaresOfVideo(file) : squaresOfPicture(file)).catch(() => []);
  const frames: { position: number; hash: bigint }[] = [];
  squares.forEach((pixels, position) => {
    const hash = hashOf(pixels);
    if (hash !== null && hash !== frames.at(-1)?.hash) frames.push({ position, hash });
  });
  return frames;
}

type File = { id: string; kind: string; storageKey: string; uploaderId: string; createdAt: Date; originalAssetId: string | null };
const fileSelect = { id: true, kind: true, storageKey: true, uploaderId: true, createdAt: true, originalAssetId: true } as const;
type Match = { id: string; createdAt: Date; matched: number; frames: number };

/** The other people's files that look like this one, on posts still up, and not themselves copies. */
function lookalikes(file: File, hashes: bigint[]): Promise<Match[]> {
  return db.$queryRaw<Match[]>`
    SELECT m.id, m."createdAt", count(DISTINCT q.position)::int AS matched,
           (SELECT count(*)::int FROM "MediaFrame" o WHERE o."mediaId" = m.id) AS frames
    FROM unnest(${hashes.map(String)}::text[]) WITH ORDINALITY AS q(hash, position)
    JOIN "MediaFrame" f ON bit_count((f.hash # q.hash::bigint)::bit(64)) <= ${BITS_APART}
    JOIN "MediaAsset" m ON m.id = f."mediaId"
    JOIN "Post" p ON p.id = m."postId"
    WHERE m."uploaderId" <> ${file.uploaderId} AND m.status = 'READY' AND m."originalAssetId" IS NULL AND p."removedAt" IS NULL
    GROUP BY m.id, m."createdAt"`;
}

/** Fingerprints a file and compares it, both ways: a file fingerprinted late may be the earlier of the two. */
async function fingerprintAndCompare(file: File): Promise<number> {
  const stored = await getStorage().get(file.storageKey);
  const frames = stored ? await fingerprintOf(file.kind, stored) : [];
  await db.$transaction([
    db.mediaFrame.createMany({ data: frames.map((frame) => ({ mediaId: file.id, ...frame })), skipDuplicates: true }),
    db.mediaAsset.update({ where: { id: file.id }, data: { framesAt: new Date() } }),
  ]);
  if (!frames.length || file.originalAssetId) return 0;
  const found = (await lookalikes(file, frames.map((frame) => frame.hash))).filter((one) => sameFootage(one.matched, frames.length, one.frames));
  const earlier = found.filter((one) => one.createdAt < file.createdAt).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0];
  const later = found.filter((one) => one.createdAt >= file.createdAt);
  const pairs = [
    ...(earlier ? [{ copyId: file.id, originalId: earlier.id, matched: earlier.matched, frames: frames.length }] : []),
    ...later.map((one) => ({ copyId: one.id, originalId: file.id, matched: one.matched, frames: frames.length })),
  ];
  // (a pair already decided stays decided: "not the same" is not asked again)
  return (await db.nearCopy.createMany({ data: pairs, skipDuplicates: true })).count;
}

/** Looks at a post's files, once they are ready (NEAR_COPY_JOB). What is still being edited waits for the sweep. */
export async function lookForCopies(postId: string): Promise<number> {
  const files = await db.mediaAsset.findMany({ where: { postId, framesAt: null, status: "READY", kind: { in: ["IMAGE", "VIDEO"] } }, select: fileSelect });
  let found = 0;
  for (const file of files) found += await fingerprintAndCompare(file);
  return found;
}

/** The hourly sweep (lib/site/housekeeping.ts), oldest first. One file that cannot be read stops nothing else. */
export async function fingerprintDue(): Promise<number> {
  const files = await db.mediaAsset.findMany({ where: { postId: { not: null }, framesAt: null, status: "READY", kind: { in: ["IMAGE", "VIDEO"] } }, orderBy: { createdAt: "asc" }, take: SWEEP_AT_ONCE, select: fileSelect });
  let found = 0;
  for (const file of files) {
    found += await fingerprintAndCompare(file).catch((error: unknown) => {
      console.error("[media] a file could not be fingerprinted", error instanceof Error ? error.message : error);
      return 0;
    });
  }
  return found;
}

const sideSelect = { id: true, kind: true, post: { select: { id: true, headline: true, body: true, anonymous: true, placeShownAt: true, createdAt: true } } } as const;
const rowSelect = { id: true, matched: true, frames: true, copy: { select: sideSelect }, original: { select: sideSelect } } as const;

/** What moderators are to look at, oldest first. The two posts and pictures alone: who posted them does not decide this. */
export async function nearCopiesToDecide(viewerId: string, now = new Date()) {
  const rows = await db.nearCopy.findMany({
    where: { decidedAt: null, copy: { originalAssetId: null, post: { removedAt: null } }, original: { post: { removedAt: null } } },
    orderBy: { createdAt: "asc" },
    take: 20,
    select: rowSelect,
  });
  return hideWhoAndWhere(rows, viewerId, now);
}

/** What moderators confirmed last, so that a mistake can be undone. */
export async function nearCopiesCredited(viewerId: string, now = new Date()) {
  const rows = await db.nearCopy.findMany({ where: { same: true }, orderBy: { decidedAt: "desc" }, take: 5, select: rowSelect });
  return hideWhoAndWhere(rows, viewerId, now);
}

/**
 * A moderator's decision: the same footage (the later post credits the first, and both reporters are told), or not.
 * Decided again, it undoes the credit. Nobody decides about their own footage.
 */
export async function decideNearCopy(moderatorId: string, id: string, same: boolean, now = new Date()): Promise<void> {
  const person = await db.user.findUnique({ where: { id: moderatorId }, select: { role: true } });
  if (person?.role !== "MODERATOR" && person?.role !== "ADMIN") throw new Error("Only a moderator can decide that.");
  const row = await db.nearCopy.findUnique({
    where: { id },
    select: { same: true, copyId: true, originalId: true, copy: { select: { uploaderId: true, postId: true } }, original: { select: { uploaderId: true, originalAssetId: true } } },
  });
  if (!row) return;
  if (row.copy.uploaderId === moderatorId || row.original.uploaderId === moderatorId) throw new Error("Another moderator has to decide this: it is your own footage.");
  // (the first of them, if the earlier one has since been found to be a copy too)
  const first = row.original.originalAssetId ?? row.originalId;
  await db.$transaction([
    db.nearCopy.update({ where: { id }, data: { same, decidedAt: now, decidedById: moderatorId } }),
    same
      ? db.mediaAsset.updateMany({ where: { id: row.copyId, originalAssetId: null }, data: { originalAssetId: first } })
      : db.mediaAsset.updateMany({ where: { id: row.copyId, originalAssetId: first }, data: { originalAssetId: null } }),
  ]);
  if (!same || row.same === true) return;
  // (neither is told who the other is: an anonymous reporter stays so, and the post says what may be said)
  await notify({ userId: row.original.uploaderId, kind: "FOOTAGE_CREDITED", postId: row.copy.postId });
  await notify({ userId: row.copy.uploaderId, kind: "CREDITED_ORIGINAL", postId: row.copy.postId });
}
