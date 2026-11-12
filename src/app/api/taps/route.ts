// What was tapped with no connection, done now (the owner, 7 November 2026: "Queue likes, comments, 'I saw this too' and
// follows offline, keeping the time they were tapped"; lib/outbox/taps.ts). Each is what the person wanted it to be
// (liked or not, said or not, followed or not), so doing it twice changes nothing; at the time it was tapped, believed
// within the last two days and never ahead of now (else now). Signed-in people only, from this site's own pages.
// Answers, for each, whether it was done; or that it could not be tried yet (too many at once: `retry`).
import { getViewer } from "@/lib/accounts/session";
import { LimitError } from "@/lib/moderation/limits";
import { toggleCorroborate } from "@/lib/posts/corroboration";
import { toggleFollow, toggleLike } from "@/lib/posts/votes";

const MOST = 50;
const BELIEVED_MS = 2 * 86_400_000;

type Asked = { id: string; kind: "like" | "saw" | "follow"; target: string; want: boolean; tappedAt?: string; distance?: number | null; follows?: "user" | "place" | "tag" };

function read(raw: unknown): Asked | null {
  if (!raw || typeof raw !== "object") return null;
  const one = raw as Record<string, unknown>;
  if (typeof one.id !== "string" || one.id.length > 80) return null;
  if (one.kind !== "like" && one.kind !== "saw" && one.kind !== "follow") return null;
  if (typeof one.target !== "string" || !one.target || one.target.length > 200) return null;
  if (typeof one.want !== "boolean") return null;
  if (one.kind === "follow" && one.follows !== "user" && one.follows !== "place" && one.follows !== "tag") return null;
  return {
    id: one.id,
    kind: one.kind,
    target: one.target,
    want: one.want,
    tappedAt: typeof one.tappedAt === "string" ? one.tappedAt : undefined,
    distance: typeof one.distance === "number" ? one.distance : null,
    follows: one.follows as Asked["follows"],
  };
}

/** When it was tapped, if that can be believed. */
function when(tappedAt: string | undefined, now: number): Date | undefined {
  const at = tappedAt ? new Date(tappedAt).getTime() : Number.NaN;
  return Number.isFinite(at) && at <= now + 60_000 && now - at < BELIEVED_MS ? new Date(Math.min(at, now)) : undefined;
}

export async function POST(request: Request) {
  // only this site's own pages may act in someone's name: a browser says when a request comes from another site
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return Response.json({ error: "That did not come from WePeep." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in to send what you tapped." }, { status: 401 });
  const sent = (await request.json().catch(() => null)) as { taps?: unknown } | null;
  const taps = Array.isArray(sent?.taps) ? sent.taps.slice(0, MOST) : [];
  const now = Date.now();
  const results: { id: string; ok: boolean; retry?: boolean; error?: string }[] = [];
  for (const raw of taps) {
    const tap = read(raw);
    if (!tap) {
      const id = typeof (raw as { id?: unknown })?.id === "string" ? (raw as { id: string }).id : "";
      if (id) results.push({ id, ok: false, error: "That could not be understood." });
      continue;
    }
    const at = when(tap.tappedAt, now);
    try {
      if (tap.kind === "like") await toggleLike(viewer.id, tap.target, tap.want, at);
      else if (tap.kind === "saw") await toggleCorroborate(viewer.id, tap.target, tap.distance ?? null, tap.want, at);
      else {
        const target = tap.follows === "user" ? { userId: tap.target } : tap.follows === "place" ? { locationId: tap.target } : { tag: tap.target };
        await toggleFollow(viewer.id, target, tap.want, at);
      }
      results.push({ id: tap.id, ok: true });
    } catch (error) {
      // (too many at once: it waits, and is tried again later)
      if (error instanceof LimitError) results.push({ id: tap.id, ok: false, retry: true, error: error.message });
      else results.push({ id: tap.id, ok: false, error: "That could not be done." });
    }
  }
  return Response.json({ results });
}
