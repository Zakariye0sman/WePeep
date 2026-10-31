// Uploading a photo, a video or a document. Signed-in people only. What is stored is the rewritten file, without its
// metadata (lib/media/process.ts).
//
// A device sending a file from its outbox gives it a key. Sent again under that key, the file is not stored twice; and
// the device can ask (GET ?key=) whether a file it sent has arrived, before it sends it again. A large file has come up
// in parts already (./parts/route.ts), and is asked for here by the same key, with all that goes with it.
import { readBlurBoxes } from "@/lib/media/blur-video";
import { discardParts, PartsMissingError, wholeFile } from "@/lib/media/parts";
import { MediaError, MAX_BYTES } from "@/lib/media/process";
import { saveUpload, uploadByKey } from "@/lib/media/upload";
import { clientIdOk } from "@/lib/outbox/logic";
import { readEdits } from "@/lib/media/picture-edits";
import { TAKES_MAX, readVideoEdits } from "@/lib/media/video-edits";
import { readWords } from "@/lib/media/video-words";
import { getViewer } from "@/lib/accounts/session";

const LARGEST = Math.max(...Object.values(MAX_BYTES));

/** Whether a file this person's device sent under a key has arrived. Only the person who sent it is told anything. */
export async function GET(request: Request) {
  const viewer = await getViewer();
  const key = new URL(request.url).searchParams.get("key");
  const found = viewer && clientIdOk(key) ? await uploadByKey(viewer.id, key) : null;
  if (!found) return Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return Response.json({ ...found, url: `/media/${found.id}` }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  // only this site's own pages may act in someone's name: a browser says when a request comes from another site
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to upload." }, { status: 401 });
  if (Number(request.headers.get("content-length") ?? 0) > LARGEST + 1024 * 1024) {
    return Response.json({ error: "That file is too large." }, { status: 413 });
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "The upload did not arrive whole. Please try again." }, { status: 400 });
  }
  const sentInParts = form.get("parts");
  const inParts = clientIdOk(sentInParts) ? sentInParts : null;
  // (the answer to the last step was lost, and it is asked again: the file is here, and its parts have gone)
  const already = inParts ? await uploadByKey(viewer.id, inParts) : null;
  if (already) return Response.json({ ...already, url: `/media/${already.id}` }, { status: 201 });
  const file = form.get("file");
  if (!inParts && (!(file instanceof File) || file.size === 0)) return Response.json({ error: "Choose a file to upload." }, { status: 400 });
  if (file instanceof File && file.size > LARGEST) return Response.json({ error: "That file is too large." }, { status: 413 });
  // the areas of a video to blur: if they were sent but cannot be read, nothing is stored (never a video unblurred by mistake)
  const sentBoxes = form.get("blurBoxes");
  const blurBoxes = typeof sentBoxes === "string" && sentBoxes ? readBlurBoxes(sentBoxes) : undefined;
  if (blurBoxes === null) return Response.json({ error: "The areas to blur did not arrive properly. Please try again." }, { status: 400 });
  // (so too the part of a video to keep, and whether its sound goes: never a video whole, or with its sound, by mistake)
  const videoEdits = readVideoEdits(form.get("videoEdits"));
  if (videoEdits === null) return Response.json({ error: "The trim did not arrive properly. Please try again." }, { status: 400 });
  // (the takes after the first, to be joined to it into one video: lib/media/join-takes.ts)
  const takes = form.getAll("take").filter((one): one is File => one instanceof File && one.size > 0);
  if (takes.length > TAKES_MAX - 1) return Response.json({ error: `Up to ${TAKES_MAX} takes can be joined.` }, { status: 400 });
  if (takes.some((take) => take.size > LARGEST)) return Response.json({ error: "A take is too large." }, { status: 413 });
  const key = form.get("clientKey");
  try {
    const input = inParts ? await wholeFile(viewer.id, inParts) : Buffer.from(await (file as File).arrayBuffer());
    const saved = await saveUpload(viewer.id, input, {
      altText: String(form.get("altText") ?? ""),
      faceBlurApplied: form.get("faceBlurApplied") === "1",
      blurBoxes,
      clientKey: clientIdOk(key) ? key : undefined,
      edits: readEdits(form.get("edits")),
      videoEdits,
      words: readWords(form.get("words")),
      takes: await Promise.all(takes.map(async (take) => Buffer.from(await take.arrayBuffer()))),
    });
    if (inParts) await discardParts(viewer.id, inParts);
    return Response.json({ ...saved, url: `/media/${saved.id}` }, { status: 201 });
  } catch (error) {
    if (error instanceof PartsMissingError) return Response.json({ error: error.message }, { status: 409 });
    if (error instanceof MediaError) return Response.json({ error: error.message }, { status: 422 });
    console.error("upload failed", error);
    return Response.json({ error: "The upload could not be saved. Please try again." }, { status: 500 });
  }
}
