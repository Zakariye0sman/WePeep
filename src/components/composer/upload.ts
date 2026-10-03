// Sending a file to the site from the browser.
/** PROCESSING: a video whose faces the site is still blurring (it cannot be published until it is READY). */
export type Uploaded = { id: string; kind: "IMAGE" | "VIDEO" | "DOCUMENT"; status: "READY" | "PROCESSING"; mimeType: string; url: string };

/** The areas of a video to blur, as fractions of the picture. */
export type BlurArea = { x: number; y: number; width: number; height: number };

export async function uploadFile(file: Blob, options: { altText?: string; faceBlurApplied?: boolean; blurAreas?: BlurArea[]; name?: string } = {}): Promise<Uploaded> {
  const form = new FormData();
  form.set("file", file, options.name ?? "upload");
  if (options.altText) form.set("altText", options.altText);
  if (options.faceBlurApplied) form.set("faceBlurApplied", "1");
  if (options.blurAreas?.length) form.set("blurBoxes", JSON.stringify(options.blurAreas));
  let response: Response;
  try {
    response = await fetch("/api/media", { method: "POST", body: form });
  } catch {
    throw new Error("The upload did not go through. Check your connection and try again.");
  }
  const data = (await response.json().catch(() => null)) as (Uploaded & { error?: string }) | null;
  if (!response.ok || !data || data.error) throw new Error(data?.error ?? "The upload could not be saved. Please try again.");
  return data;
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
