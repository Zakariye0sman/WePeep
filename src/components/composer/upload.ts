// Sending a file to the site from the browser.
import { PART_BYTES, PARTS_FROM_BYTES, partsIn } from "@/lib/media/part-rules";
import type { VideoEdits } from "@/lib/media/video-edits";
import { newClientId } from "@/lib/outbox/logic";

/** PROCESSING: a video the site is still blurring, trimming or taking the sound off (it cannot be published until it is READY). */
export type Uploaded = { id: string; kind: "IMAGE" | "VIDEO" | "DOCUMENT" | "AUDIO"; status: "READY" | "PROCESSING"; mimeType: string; url: string };

/** The areas of a video to blur, as fractions of the picture. */
export type BlurArea = { x: number; y: number; width: number; height: number };

/**
 * Why an upload did not happen. "network": the site was not reached at all (no connection), so the file can be kept
 * and sent later. "signed-out": the sign-in has ended. "refused": the site will not take this file, and says why.
 * "server": the site failed; trying again later may work.
 */
export class UploadError extends Error {
  constructor(
    message: string,
    public readonly kind: "network" | "signed-out" | "refused" | "server",
  ) {
    super(message);
  }
}

/** How many times a part is tried at once before the connection is called lost, and how long between. */
const PART_TRIES = 3;
const PART_RETRY_MS = 1500;

/** Why the site would not take something, from its answer. */
function refusal(response: Response, said: string | undefined, fallback: string): UploadError {
  const kind = response.status === 401 ? "signed-out" : response.status >= 400 && response.status < 500 && response.status !== 409 && said ? "refused" : "server";
  return new UploadError(said ?? fallback, kind);
}

/** One part, with a few tries: a poor signal comes and goes. */
async function sendPart(key: string, n: number, part: ArrayBuffer): Promise<void> {
  const fingerprint = [...new Uint8Array(await crypto.subtle.digest("SHA-256", part))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  for (let tried = 1; ; tried += 1) {
    let response: Response;
    try {
      response = await fetch(`/api/media/parts?key=${encodeURIComponent(key)}&n=${n}`, { method: "PUT", headers: { "x-part-sha256": fingerprint }, body: part });
    } catch {
      if (tried >= PART_TRIES) throw new UploadError("The upload did not go through. Check your connection and try again.", "network");
      await new Promise((resolve) => setTimeout(resolve, PART_RETRY_MS * tried));
      continue;
    }
    if (response.ok) return;
    if (response.status === 409 && tried < PART_TRIES) continue;   // (it did not arrive whole)
    throw refusal(response, ((await response.json().catch(() => null)) as { error?: string } | null)?.error, "The upload could not be saved. Please try again.");
  }
}

/** Sends what the site does not already have of a large file (lib/media/parts.ts). A lost connection costs one part. */
async function sendParts(file: Blob, key: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`/api/media/parts?key=${encodeURIComponent(key)}&bytes=${file.size}`, { cache: "no-store" });
  } catch {
    throw new UploadError("The upload did not go through. Check your connection and try again.", "network");
  }
  const data = (await response.json().catch(() => null)) as { have?: number[]; error?: string } | null;
  if (!response.ok || !data?.have) throw refusal(response, data?.error, "The upload could not be saved. Please try again.");
  const here = new Set(data.have);
  for (let n = 0; n < partsIn(file.size); n += 1) {
    if (here.has(n)) continue;
    await sendPart(key, n, await file.slice(n * PART_BYTES, (n + 1) * PART_BYTES).arrayBuffer());
  }
}

/**
 * `key`: an identifier this device made for the file (the outbox's). Sent again under the same key, the site gives
 * back the upload it already has, and a large file goes on from the parts that arrived. (Not one with takes to join,
 * which go together; nor where the browser cannot fingerprint a part, which it cannot on a plain http address.)
 */
export async function uploadFile(file: Blob, options: { altText?: string; faceBlurApplied?: boolean; blurAreas?: BlurArea[]; name?: string; key?: string; edits?: readonly string[]; videoEdits?: VideoEdits | null; words?: readonly { at: number; until: number; text: string; top: boolean }[]; takes?: readonly Blob[] } = {}): Promise<Uploaded> {
  const inParts = file.size >= PARTS_FROM_BYTES && !options.takes?.length && Boolean(globalThis.crypto?.subtle);
  const key = options.key ?? (inParts ? newClientId() : undefined);
  if (inParts) await sendParts(file, key!);
  const form = new FormData();
  if (inParts) form.set("parts", key!);
  else form.set("file", file, options.name ?? "upload");
  if (key) form.set("clientKey", key);
  if (options.altText) form.set("altText", options.altText);
  if (options.faceBlurApplied) form.set("faceBlurApplied", "1");
  if (options.blurAreas?.length) form.set("blurBoxes", JSON.stringify(options.blurAreas));
  if (options.edits?.length) form.set("edits", options.edits.join(","));   // (an edited picture says so: lib/media/picture-edits.ts)
  if (options.videoEdits) form.set("videoEdits", JSON.stringify(options.videoEdits));   // (and a trimmed video: lib/media/video-edits.ts)
  if (options.words?.length) form.set("words", JSON.stringify(options.words));   // (words on a video: lib/media/video-words.ts)
  options.takes?.forEach((take, at) => form.append("take", take, `take-${at + 2}`));   // (more takes, joined to it: lib/media/join-takes.ts)
  let response: Response;
  try {
    response = await fetch("/api/media", { method: "POST", body: form });
  } catch {
    throw new UploadError("The upload did not go through. Check your connection and try again.", "network");
  }
  const data = (await response.json().catch(() => null)) as (Uploaded & { error?: string }) | null;
  if (!response.ok || !data || data.error) throw refusal(response, data?.error, "The upload could not be saved. Please try again.");
  return data;
}

/** The upload the site already has under a key this device made, or null (it has none, or could not be asked). */
export async function uploadedUnder(key: string): Promise<Uploaded | null> {
  try {
    const response = await fetch(`/api/media?key=${encodeURIComponent(key)}`, { cache: "no-store" });
    return response.ok ? ((await response.json()) as Uploaded) : null;
  } catch {
    return null;
  }
}

/** Sets the description of a file already sent. Gives back why not, or null when it was set. */
export async function describeUpload(id: string, altText: string): Promise<string | null> {
  try {
    const response = await fetch(`/api/media/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ altText }) });
    if (response.ok) return null;
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    return data?.error ?? "The description could not be saved. Please try again.";
  } catch {
    return "There is no connection just now. Please try again.";
  }
}

/** Where the site is with an upload: READY, PROCESSING, FAILED, or GONE (deleted, or not this person's). */
export async function uploadStatus(id: string): Promise<"READY" | "PROCESSING" | "FAILED" | "GONE" | null> {
  try {
    const response = await fetch(`/api/media/${encodeURIComponent(id)}`, { cache: "no-store" });
    if (response.status === 404) return "GONE";
    if (!response.ok) return null;
    const data = (await response.json()) as { status?: string };
    return data.status === "READY" || data.status === "PROCESSING" || data.status === "FAILED" ? data.status : null;
  } catch {
    return null;   // (no connection just now: asked again shortly)
  }
}

export const ACCEPTED_FILES = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime,application/pdf";
