// A phone turning its notifications on (POST: the subscription its browser made) or off (DELETE: its address), for the
// person signed in on it (lib/notifications/push.ts). It belongs to that sign-in: signing out on the phone, or everywhere, ends it.
import { cookies } from "next/headers";

import { db } from "@/lib/db";
import { PushError, forgetPhone, savePhone } from "@/lib/notifications/push";
import { getViewer } from "@/lib/accounts/session";

/** The sign-in this request comes with, if it is the viewer's own and still good. */
async function thisSignIn(userId: string): Promise<string | null> {
  const jar = await cookies();
  // (the name has a prefix where the site is reached over https, as the live site is)
  const token = jar.get("__Secure-authjs.session-token")?.value ?? jar.get("authjs.session-token")?.value;
  if (!token) return null;
  const session = await db.session.findUnique({ where: { sessionToken: token }, select: { userId: true, expires: true } });
  return session && session.userId === userId && session.expires > new Date() ? token : null;
}

function sameSite(request: Request): boolean {
  const from = request.headers.get("sec-fetch-site");
  return !from || from === "same-origin";
}

export async function POST(request: Request) {
  if (!sameSite(request)) return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  const token = viewer ? await thisSignIn(viewer.id) : null;
  if (!viewer || !token) return Response.json({ error: "Sign in on this phone first." }, { status: 401 });
  try {
    await savePhone(viewer.id, token, await request.json().catch(() => null));
  } catch (error) {
    if (error instanceof PushError) return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
  return Response.json({ on: true });
}

export async function DELETE(request: Request) {
  if (!sameSite(request)) return Response.json({ error: "That did not come from Prosophic." }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Sign in first." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint === "string") await forgetPhone(viewer.id, body.endpoint);
  return Response.json({ on: false });
}
