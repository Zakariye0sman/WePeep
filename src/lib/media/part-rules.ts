// How a large file is cut up to be sent (the owner's spec, 29 October 2026: "Resumable uploads and low-bandwidth mode"):
// the numbers both the browser and the server go by, with nothing of either in this file.

/** A file this large or larger goes up in parts. */
export const PARTS_FROM_BYTES = 8 * 1024 * 1024;
/** Each part, but the last. Small enough to get through on a poor signal, and well under what a proxy lets through. */
export const PART_BYTES = 4 * 1024 * 1024;
/** How long the parts of a file that never finished are kept: they are the file as sent, with its metadata. */
export const PARTS_KEPT_HOURS = 6;

/** How many parts a file of this size has. */
export const partsIn = (bytes: number): number => Math.ceil(bytes / PART_BYTES);

/** How long the part numbered `n` of such a file is, counting from 0. */
export const partBytes = (bytes: number, n: number): number => (n < partsIn(bytes) - 1 ? PART_BYTES : bytes - PART_BYTES * (partsIn(bytes) - 1));
