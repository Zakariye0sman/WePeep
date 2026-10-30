// Sending a file to the site from the browser.
import type { VideoEdits } from "@/lib/media/video-edits";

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

/**
 * `key`: an identifier this device made for the file (the outbox's). Sent again under the same key, the site gives
 * back the upload it already has.
 */
export async function uploadFile(file: Blob, options: { altText?: string; faceBlurApplied?: boolean; blurAreas?: BlurArea[]; name?: string; key?: string; edits?: readonly string[]; videoEdits?: VideoEdits | null; words?: readonly { at: number; until: number; text: string; top: boolean }[]; takes?: readonly Blob[] } = {}): Promise<Uploaded> {
  const form = new FormData();
  form.set("file", file, options.name ?? "upload");
  if (options.key) form.set("clientKey", options.key);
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
  if (!response.ok || !data || data.error) {
    const kind = response.status === 401 ? "signed-out" : response.status >= 400 && response.status < 500 && data?.error ? "refused" : "server";
    throw new UploadError(data?.error ?? "The upload could not be saved. Please try again.", kind);
  }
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
