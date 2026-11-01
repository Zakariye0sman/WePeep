// Who may see a setting-up step after the first: someone signed in who has chosen a username.
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { safeReturnPath } from "@/lib/accounts/session";

export async function settingUp(nextParam: string | string[] | undefined): Promise<{ userId: string; username: string; displayName: string | null; next: string }> {
  const next = safeReturnPath(nextParam);
  const session = await auth();
  if (!session?.user?.id) redirect("/signin");
  if (!session.user.username) redirect(`/welcome?next=${encodeURIComponent(next)}`);
  if (session.user.awaitingParent) redirect(`/welcome/parent?next=${encodeURIComponent(next)}`);
  return { userId: session.user.id, username: session.user.username, displayName: session.user.displayName, next };
}
