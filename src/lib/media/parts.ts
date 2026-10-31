// Uploads that resume (the owner's spec, 29 October 2026: "Resumable uploads and low-bandwidth mode"). A large file goes up
// in parts (lib/media/part-rules.ts), so that a signal lost at 90% costs one part and not the whole video, and the device
// asks which parts have arrived before it goes on. When all are here, the file is made whole and stored as any upload is
// (lib/media/upload.ts), and the parts go. It also keeps each request small enough for a proxy that refuses large ones.
//
// The parts are the file as sent, metadata and all, which nothing else here keeps. So they last only until the file is
// whole, PARTS_KEPT_HOURS at most if it never is, and the panic button and deleting the account take them at once.
import { createHash } from "node:crypto";

import { db } from "@/lib/db";
import { MAX_BYTES, MediaError } from "@/lib/media/process";
import { partBytes, partsIn, PARTS_KEPT_HOURS } from "@/lib/media/part-rules";
import { getStorage } from "@/lib/storage";

/** How many unfinished files one person may have here at once: a brake on filling the disk with parts. */
export const OPEN_AT_ONCE = 3;
const LARGEST = Math.max(...Object.values(MAX_BYTES));

/** The parts are not all here: the device is to ask which, and send them. */
export class PartsMissingError extends Error {}

const keyOf = (uploaderId: string, clientKey: string, n: number) => `parts/${uploaderId}/${clientKey}/${n}`;
type Row = { uploaderId: string; clientKey: string; bytes: number };

/** Takes a file's parts away, and what is known of them. */
async function forget(row: Row): Promise<void> {
  const storage = getStorage();
  for (let n = 0; n < partsIn(row.bytes); n += 1) await storage.delete(keyOf(row.uploaderId, row.clientKey, n)).catch(() => undefined);
  await db.partialUpload.deleteMany({ where: { uploaderId: row.uploaderId, clientKey: row.clientKey } });
}

const stale = (createdAt: Date, now: Date) => now.getTime() - createdAt.getTime() >= PARTS_KEPT_HOURS * 3_600_000;

/** Begins a file, or finds it again: which parts are already here. The same key with another size starts afresh. */
export async function partsHere(uploaderId: string, clientKey: string, bytes: number, now = new Date()): Promise<number[]> {
  if (!Number.isSafeInteger(bytes) || bytes < 1) throw new MediaError("That file could not be read.");
  if (bytes > LARGEST) throw new MediaError("That file is too large.");
  const row = await db.partialUpload.findUnique({ where: { uploaderId_clientKey: { uploaderId, clientKey } }, select: { uploaderId: true, clientKey: true, bytes: true, have: true, createdAt: true } });
  if (row && row.bytes === bytes && !stale(row.createdAt, now)) return [...new Set(row.have)].sort((a, b) => a - b);
  if (row) await forget(row);
  if ((await db.partialUpload.count({ where: { uploaderId } })) >= OPEN_AT_ONCE) throw new MediaError("Several large files are still on their way. Let them finish first.");
  await db.partialUpload.create({ data: { uploaderId, clientKey, bytes, have: [], createdAt: now } });
  return [];
}

/** Keeps a part. Sent twice, it is kept once. It has to be the right length, and what the device says it sent. */
export async function keepPart(uploaderId: string, clientKey: string, n: number, data: Buffer, sha256: string): Promise<void> {
  const row = await db.partialUpload.findUnique({ where: { uploaderId_clientKey: { uploaderId, clientKey } }, select: { bytes: true, have: true } });
  if (!row) throw new PartsMissingError("That upload is no longer here.");
  if (!Number.isInteger(n) || n < 0 || n >= partsIn(row.bytes)) throw new MediaError("That part does not belong to this file.");
  if (data.length !== partBytes(row.bytes, n) || createHash("sha256").update(data).digest("hex") !== sha256) throw new PartsMissingError("That part did not arrive whole.");
  await getStorage().put(keyOf(uploaderId, clientKey, n), data, "application/octet-stream");
  if (!row.have.includes(n)) await db.partialUpload.update({ where: { uploaderId_clientKey: { uploaderId, clientKey } }, data: { have: { push: n } } });
}

/** The whole file, once every part is here. */
export async function wholeFile(uploaderId: string, clientKey: string): Promise<Buffer> {
  const row = await db.partialUpload.findUnique({ where: { uploaderId_clientKey: { uploaderId, clientKey } }, select: { bytes: true, have: true } });
  if (!row || new Set(row.have).size !== partsIn(row.bytes)) throw new PartsMissingError("Some of that file has not arrived yet.");
  const whole = Buffer.allocUnsafe(row.bytes);
  const storage = getStorage();
  for (let n = 0; n < partsIn(row.bytes); n += 1) {
    const part = await storage.get(keyOf(uploaderId, clientKey, n));
    if (!part || part.length !== partBytes(row.bytes, n)) throw new PartsMissingError("Some of that file has not arrived yet.");
    part.copy(whole, n * partBytes(row.bytes, 0));
  }
  return whole;
}

/** The file is whole: its parts go. */
export async function discardParts(uploaderId: string, clientKey: string): Promise<void> {
  const row = await db.partialUpload.findUnique({ where: { uploaderId_clientKey: { uploaderId, clientKey } }, select: { uploaderId: true, clientKey: true, bytes: true } });
  if (row) await forget(row);
}

/** Everything of someone's still on its way: the panic button, and deleting an account. */
export async function discardPartsOf(uploaderId: string): Promise<void> {
  const rows = await db.partialUpload.findMany({ where: { uploaderId }, select: { uploaderId: true, clientKey: true, bytes: true } });
  for (const row of rows) await forget(row);
}

/** What never finished (hourly, lib/site/housekeeping.ts). */
export async function discardOldParts(now = new Date()): Promise<number> {
  const rows = await db.partialUpload.findMany({ where: { createdAt: { lte: new Date(now.getTime() - PARTS_KEPT_HOURS * 3_600_000) } }, select: { uploaderId: true, clientKey: true, bytes: true }, take: 200 });
  for (const row of rows) await forget(row);
  return rows.length;
}
