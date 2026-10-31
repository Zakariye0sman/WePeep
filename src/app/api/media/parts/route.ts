// A large file, a part at a time (lib/media/parts.ts). GET: which parts have arrived, beginning the file if it is new.
// PUT: one part. The whole goes through POST /api/media, which asks for it by the same key. Only ever one's own.
import { getViewer } from "@/lib/accounts/session";
import { PART_BYTES } from "@/lib/media/part-rules";
import { keepPart, partsHere, PartsMissingError } from "@/lib/media/parts";
import { MediaError } from "@/lib/media/process";
import { clientIdOk } from "@/lib/outbox/logic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  // only this site's own pages may act in someone's name: a browser says when a request comes from another site
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to upload." }, { status: 401 });
  const asked = new URL(request.url).searchParams;
  const key = asked.get("key");
  if (!clientIdOk(key)) return Response.json({ error: "That upload could not be read." }, { status: 400 });
  try {
    return Response.json({ have: await partsHere(viewer.id, key, Number(asked.get("bytes"))) }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof MediaError) return Response.json({ error: error.message }, { status: 422 });
    throw error;
  }
}

export async function PUT(request: Request) {
  // only this site's own pages may act in someone's name: a browser says when a request comes from another site
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to upload." }, { status: 401 });
  if (Number(request.headers.get("content-length") ?? 0) > PART_BYTES) return Response.json({ error: "That part is too large." }, { status: 413 });
  const asked = new URL(request.url).searchParams;
  const key = asked.get("key");
  if (!clientIdOk(key)) return Response.json({ error: "That upload could not be read." }, { status: 400 });
  try {
    const body = Buffer.from(await request.arrayBuffer());
    if (body.length > PART_BYTES) return Response.json({ error: "That part is too large." }, { status: 413 });
    await keepPart(viewer.id, key, Number(asked.get("n")), body, request.headers.get("x-part-sha256") ?? "");
    return new Response(null, { status: 204 });
  } catch (error) {
    // (one that did not arrive whole, or an upload no longer here, is sent again: 409, which the device does not give up on)
    if (error instanceof PartsMissingError) return Response.json({ error: error.message }, { status: 409 });
    if (error instanceof MediaError) return Response.json({ error: error.message }, { status: 422 });
    throw error;
  }
}
