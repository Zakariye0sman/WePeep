// Where an account is signed in (the owner's spec, 29 October 2026: "Two-factor authentication, login alerts, active
// sessions"). There are no passwords: each sign-in is a session made by an emailed link, and each new one is told to the
// person at once (lib/notifications, always told). Settings, Safety lists them, the one in use marked, and any can be
// ended from there, or all of them ("Sign out everywhere").
//
// A session is named on the page by a fingerprint of its token, never by the token itself: whoever held a token could
// act as the person with it.
import { createHash } from "node:crypto";

import { db } from "@/lib/db";

export const sessionMark = (token: string): string => createHash("sha256").update(token).digest("hex").slice(0, 20);

export type SignIn = { mark: string; createdAt: Date; usedAt: Date; here: boolean; phoneNotified: boolean };

/** Their sign-ins still good, the most recently used first (`current`: the token of the one in use, if known). */
export async function signInsOf(userId: string, current: string | null, now = new Date()): Promise<SignIn[]> {
  const rows = await db.session.findMany({
    where: { userId, expires: { gt: now } },
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: { sessionToken: true, createdAt: true, updatedAt: true, _count: { select: { phones: true } } },
  });
  return rows.map((row) => ({ mark: sessionMark(row.sessionToken), createdAt: row.createdAt, usedAt: row.updatedAt, here: row.sessionToken === current, phoneNotified: row._count.phones > 0 }));
}

/** Ends one of their sign-ins, by its mark. False when there is none such (already ended). */
export async function endSignIn(userId: string, mark: string): Promise<boolean> {
  const rows = await db.session.findMany({ where: { userId }, select: { sessionToken: true } });
  const found = rows.find((row) => sessionMark(row.sessionToken) === mark);
  if (!found) return false;
  await db.session.deleteMany({ where: { sessionToken: found.sessionToken, userId } });
  return true;
}
