// Who is asking. Server-side only.
import { redirect } from "next/navigation";

import { auth } from "@/auth";

export type Viewer = {
  id: string;
  username: string;
  displayName: string | null;
  /** Their profile picture (components/people/avatar.tsx), if they chose one. */
  avatarId?: string | null;
  role: "USER" | "MODERATOR" | "ADMIN";
  /** Under 17 (lib/accounts/teens.ts). */
  teen?: boolean;
};

/**
 * The signed-in person, or null. Someone who has signed in but not yet chosen a username is not a viewer yet; nor is a
 * teen no parent has agreed for: to everything here they are not signed in, so the account can do nothing at all.
 */
export async function getViewer(): Promise<Viewer | null> {
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.username || user.awaitingParent) return null;
  return { id: user.id, username: user.username, displayName: user.displayName, avatarId: user.avatarId, role: user.role, teen: user.teen };
}

/** The signed-in person; otherwise the browser is sent to sign in (or to choose a username, or to ask a parent) and back here after. */
export async function requireViewer(returnTo: string): Promise<Viewer> {
  const session = await auth();
  if (!session?.user?.id) redirect(`/signin?callbackUrl=${encodeURIComponent(returnTo)}`);
  if (!session.user.username) redirect(`/welcome?next=${encodeURIComponent(returnTo)}`);
  if (session.user.awaitingParent) redirect(`/welcome/parent?next=${encodeURIComponent(returnTo)}`);
  return { id: session.user.id, username: session.user.username, displayName: session.user.displayName, avatarId: session.user.avatarId, role: session.user.role, teen: session.user.teen };
}

/** Only a path on this site may be returned to: never another site's address. */
export function safeReturnPath(value: string | string[] | undefined, fallback = "/"): string {
  const path = Array.isArray(value) ? value[0] : value;
  // (a browser drops a tab or a line break from an address before reading it, so "/<tab>/evil.example" is "//evil.example")
  return path && path.startsWith("/") && !path.startsWith("//") && !path.includes("\\") && !/\p{Cc}/u.test(path) ? path : fallback;
}
