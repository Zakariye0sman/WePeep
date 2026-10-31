// What happens to a file between a reporter's phone and the site: reporter safety.
//
// Nothing uploaded is stored, or shown, as it arrived. A photo or a video carries more than the picture: where it was
// taken (GPS), when, with which device, sometimes the owner's name. Every upload is rewritten here so that it carries
// none of that:
//   - a photo is decoded and re-encoded (which drops EXIF, GPS, XMP and device data), turned upright first so that
//     removing the orientation tag does not turn it on its side;
//   - a video is copied into a new container with all metadata and chapters left out (the pictures and sound are not
//     re-encoded, so it is fast and loses no quality);
//   - a PDF has its document information (author, creator, producer, dates, title) cleared.
// A video whose reporter marked faces to blur is re-encoded afterwards, with those parts pixelated (blur-video.ts).
// What a file IS is decided by its first bytes, never by the name or the type the browser claimed.

import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import ffmpegPath from "ffmpeg-static";
import { PDFDict, PDFDocument, PDFName, PDFStream } from "pdf-lib";
import sharp from "sharp";

export type MediaKind = "IMAGE" | "VIDEO" | "DOCUMENT" | "AUDIO";

export type Sniffed = { kind: MediaKind; mimeType: string; extension: string };

export type Processed = Sniffed & {
  data: Buffer;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  metadataStripped: true;
};

/** Upload limits, in bytes. A phone video is the big one. */
export const MAX_BYTES: Record<MediaKind, number> = {
  IMAGE: 25 * 1024 * 1024,
  VIDEO: 500 * 1024 * 1024,
  DOCUMENT: 25 * 1024 * 1024,
  AUDIO: 25 * 1024 * 1024,
};

export class MediaError extends Error {}

const ascii = (buffer: Buffer, start: number, end: number) => buffer.subarray(start, end).toString("latin1");

/** What the file is, from its first bytes; null if it is none of the kinds accepted. */
export function sniff(buffer: Buffer): Sniffed | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { kind: "IMAGE", mimeType: "image/jpeg", extension: "jpg" };
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { kind: "IMAGE", mimeType: "image/png", extension: "png" };
  if (ascii(buffer, 0, 4) === "RIFF" && ascii(buffer, 8, 12) === "WEBP") return { kind: "IMAGE", mimeType: "image/webp", extension: "webp" };
  if (ascii(buffer, 0, 4) === "GIF8") return { kind: "IMAGE", mimeType: "image/gif", extension: "gif" };
  if (ascii(buffer, 0, 5) === "%PDF-") return { kind: "DOCUMENT", mimeType: "application/pdf", extension: "pdf" };
  // (a voice message: Ogg from some phones; the others record WebM or MP4 with no picture, told apart in processUpload)
  if (ascii(buffer, 0, 4) === "OggS") return { kind: "AUDIO", mimeType: "audio/ogg", extension: "ogg" };
  if (buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return { kind: "VIDEO", mimeType: "video/webm", extension: "webm" };
  if (ascii(buffer, 4, 8) === "ftyp") {
    const brand = ascii(buffer, 8, 12);
    if (brand === "avif" || brand === "avis") return { kind: "IMAGE", mimeType: "image/avif", extension: "avif" };
    if (brand === "qt  ") return { kind: "VIDEO", mimeType: "video/quicktime", extension: "mov" };
    if (brand === "M4A ") return { kind: "AUDIO", mimeType: "audio/mp4", extension: "m4a" };
    if (brand.startsWith("hei") || brand === "mif1" || brand === "msf1") return null;   // HEIC: not decodable here; the phone can send JPEG
    return { kind: "VIDEO", mimeType: "video/mp4", extension: "mp4" };
  }
  return null;
}

async function processImage(input: Buffer, sniffed: Sniffed): Promise<Processed> {
  try {
    // (animated: every frame of a GIF or WebP is kept; rotate(): upright by its EXIF orientation, then the tag goes)
    const image = sharp(input, { animated: true, failOn: "error", limitInputPixels: 100_000_000 }).rotate();
    const encoded =
      sniffed.mimeType === "image/jpeg" ? image.jpeg({ quality: 88, mozjpeg: true })
      : sniffed.mimeType === "image/png" ? image.png()
      : sniffed.mimeType === "image/webp" ? image.webp({ quality: 88 })
      : sniffed.mimeType === "image/gif" ? image.gif()
      : image.avif({ quality: 60 });
    // sharp writes no metadata unless asked to keep it: nothing of the original's EXIF, GPS, XMP or ICC is carried over.
    const { data, info } = await encoded.toBuffer({ resolveWithObject: true });
    return { ...sniffed, data, width: info.width, height: info.pageHeight ?? info.height, durationSeconds: null, metadataStripped: true };
  } catch {
    throw new MediaError("That image could not be read. Try saving it again as a JPEG or PNG.");
  }
}

/** Runs ffmpeg; with a time limit, it is stopped (and this throws) when it runs longer. */
export function runFfmpeg(args: string[], options: { timeoutMs?: number } = {}): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) return reject(new MediaError("Video processing is not available on this server."));
    const child = spawn(ffmpegPath, args, { windowsHide: true });
    let stderr = "";
    let timedOut = false;
    const timer = options.timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          child.kill("SIGKILL");
        }, options.timeoutMs)
      : null;
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString("utf8")).slice(-20_000);
    });
    child.on("error", (error) => {
      if (timer) clearTimeout(timer);
      console.error("[media] ffmpeg could not be started", error);
      reject(new MediaError("Video processing is not available on this server just now."));
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      if (timedOut) reject(new MediaError("That video took too long to process."));
      else resolve({ code: code ?? 1, stderr });
    });
  });
}

/** What ffmpeg reports about a file (its stderr when asked only to read it): used to check the result. */
export async function describeVideo(file: string): Promise<string> {
  return (await runFfmpeg(["-hide_banner", "-i", file])).stderr;
}

/** A video's stored size and length, from what describeVideo reports (null where it does not say). */
export function readVideoInfo(described: string): { width: number | null; height: number | null; durationSeconds: number | null } {
  const duration = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(described);
  const size = /, (\d{2,5})x(\d{2,5})[\s,]/.exec(described);
  return {
    width: size ? Number(size[1]) : null,
    height: size ? Number(size[2]) : null,
    durationSeconds: duration ? Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3]) : null,
  };
}

async function processVideo(input: Buffer, sniffed: Sniffed): Promise<Processed> {
  const work = await mkdtemp(path.join(tmpdir(), "prosophic-media-"));
  const source = path.join(work, `in.${sniffed.extension}`);
  // (a QuicktTime file comes out as MP4: the same streams in the container every browser plays)
  const out: Sniffed = sniffed.mimeType === "video/webm" ? sniffed : { kind: "VIDEO", mimeType: "video/mp4", extension: "mp4" };
  const target = path.join(work, `out.${out.extension}`);
  try {
    await writeFile(source, input);
    const result = await runFfmpeg([
      "-hide_banner", "-nostdin", "-y", "-i", source,
      "-map", "0:v:0", "-map", "0:a?",        // the picture and, if there is one, the sound; no data or subtitle tracks
      "-c", "copy",                            // not re-encoded
      "-map_metadata", "-1", "-map_chapters", "-1",
      "-fflags", "+bitexact", "-flags:v", "+bitexact", "-flags:a", "+bitexact",
      ...(out.extension === "mp4" ? ["-movflags", "+faststart"] : []),
      target,
    ]);
    if (result.code !== 0) throw new MediaError("That video could not be read. MP4 and WebM work best.");
    const data = await readFile(target);
    return { ...out, data, ...readVideoInfo(await describeVideo(target)), metadataStripped: true };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** Whether a WebM or MP4 file holds sound and no picture (a phone's recorder makes voice messages so). */
async function soundOnly(input: Buffer, sniffed: Sniffed): Promise<boolean> {
  const work = await mkdtemp(path.join(tmpdir(), "prosophic-media-"));
  const source = path.join(work, `in.${sniffed.extension}`);
  try {
    await writeFile(source, input);
    const described = await describeVideo(source);
    return /Stream #\S+.*: Audio:/.test(described) && !/Stream #\S+.*: Video:/.test(described);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** A sound recording: its sound copied into a new file of its own kind (not re-encoded), and nothing else of it. */
async function processAudio(input: Buffer, sniffed: Sniffed): Promise<Processed> {
  const work = await mkdtemp(path.join(tmpdir(), "prosophic-media-"));
  const source = path.join(work, `in.${sniffed.extension}`);
  const out: Sniffed = sniffed.extension === "webm" ? { kind: "AUDIO", mimeType: "audio/webm", extension: "webm" } : sniffed.extension === "ogg" ? { kind: "AUDIO", mimeType: "audio/ogg", extension: "ogg" } : { kind: "AUDIO", mimeType: "audio/mp4", extension: "m4a" };
  const target = path.join(work, `out.${out.extension}`);
  try {
    await writeFile(source, input);
    const result = await runFfmpeg([
      "-hide_banner", "-nostdin", "-y", "-i", source,
      "-vn", "-map", "0:a:0",                  // the sound alone
      "-c", "copy",
      "-map_metadata", "-1", "-map_chapters", "-1",
      "-fflags", "+bitexact", "-flags:a", "+bitexact",
      ...(out.extension === "m4a" ? ["-movflags", "+faststart"] : []),
      target,
    ]);
    if (result.code !== 0) throw new MediaError("That recording could not be read. Please record it again.");
    const data = await readFile(target);
    return { ...out, data, width: null, height: null, durationSeconds: readVideoInfo(await describeVideo(target)).durationSeconds, metadataStripped: true };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/**
 * What a PDF says of itself apart from those fields: its XMP blocks, on a page or a picture as well as on the document,
 * which repeat them and more (an author's name, the program, the dates), what programs leave for themselves, and whose
 * a comment on a page is. (A form's field keeps its "T", which is the field's name, not a person's.)
 */
function withoutHiddenDetails(document: PDFDocument): void {
  const [METADATA, PIECES, TYPE, RECT, SUBTYPE, WIDGET, TITLE] = ["Metadata", "PieceInfo", "Type", "Rect", "Subtype", "Widget", "T"].map((name) => PDFName.of(name));
  for (const [ref, object] of document.context.enumerateIndirectObjects()) {
    const details = object instanceof PDFStream ? object.dict : object instanceof PDFDict ? object : null;
    if (!details) continue;
    if (details.get(TYPE) === METADATA) {
      document.context.delete(ref);
      continue;
    }
    details.delete(METADATA);
    details.delete(PIECES);
    if (details.has(RECT) && details.has(SUBTYPE) && details.get(SUBTYPE) !== WIDGET) details.delete(TITLE);
  }
}

async function processPdf(input: Buffer, sniffed: Sniffed): Promise<Processed> {
  try {
    const original = await PDFDocument.load(input, { updateMetadata: false });
    // (its pages, into a new document: what the old one holds besides stays behind, earlier versions of its details,
    // files attached to it, its scripts, and anything left over that nothing points to any more)
    const document = await PDFDocument.create({ updateMetadata: false });
    for (const page of await document.copyPages(original, original.getPageIndices())) document.addPage(page);
    document.setTitle("");
    document.setAuthor("");
    document.setSubject("");
    document.setKeywords([]);
    document.setCreator("");
    document.setProducer("");
    const epoch = new Date(0);
    document.setCreationDate(epoch);
    document.setModificationDate(epoch);
    withoutHiddenDetails(document);
    const data = Buffer.from(await document.save({ useObjectStreams: true }));
    return { ...sniffed, data, width: null, height: null, durationSeconds: null, metadataStripped: true };
  } catch {
    throw new MediaError("That PDF could not be read. If it is password-protected, remove the password and try again.");
  }
}

/**
 * The file as it will be stored: recognised by its bytes, within the size limit for its kind, and rewritten without
 * its metadata. Throws MediaError (with a sentence a person can act on) for anything that cannot be accepted.
 */
export async function processUpload(input: Buffer): Promise<Processed> {
  const sniffed = sniff(input);
  if (!sniffed) throw new MediaError("That kind of file is not accepted. Photos (JPEG, PNG, WebP, GIF), video (MP4, WebM, MOV) and PDF documents are.");
  if (input.length > MAX_BYTES[sniffed.kind]) {
    throw new MediaError(`That file is too large: the limit for this kind is ${Math.round(MAX_BYTES[sniffed.kind] / (1024 * 1024))} MB.`);
  }
  if (sniffed.kind === "IMAGE") return processImage(input, sniffed);
  if (sniffed.kind === "AUDIO") return processAudio(input, sniffed);
  if (sniffed.kind === "VIDEO") {
    // (a WebM or an MP4 with sound and no picture is a voice message: kept as sound, and within the sound's size limit)
    if (await soundOnly(input, sniffed)) {
      if (input.length > MAX_BYTES.AUDIO) throw new MediaError(`That recording is too large: the limit is ${Math.round(MAX_BYTES.AUDIO / (1024 * 1024))} MB.`);
      return processAudio(input, sniffed);
    }
    return processVideo(input, sniffed);
  }
  return processPdf(input, sniffed);
}
