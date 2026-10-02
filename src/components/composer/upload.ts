// Sending a file to the site from the browser.
export type Uploaded = { id: string; kind: "IMAGE" | "VIDEO" | "DOCUMENT"; mimeType: string; url: string };

export async function uploadFile(file: Blob, options: { altText?: string; faceBlurApplied?: boolean; name?: string } = {}): Promise<Uploaded> {
  const form = new FormData();
  form.set("file", file, options.name ?? "upload");
  if (options.altText) form.set("altText", options.altText);
  if (options.faceBlurApplied) form.set("faceBlurApplied", "1");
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

export const ACCEPTED_FILES = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime,application/pdf";
