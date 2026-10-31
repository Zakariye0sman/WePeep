// Finding friends from one's contacts (lib/social/find.ts): only people who chose to be found this way can be; and
// that choice for oneself.
import type { Metadata } from "next";
import Link from "next/link";

import { findableAction } from "@/app/actions";
import { FindFriends } from "@/components/people/find-friends";
import { ActionForm } from "@/components/shell/action-form";
import { db } from "@/lib/db";
import { requireViewer } from "@/lib/accounts/session";

export const metadata: Metadata = { title: "Find friends" };
export const dynamic = "force-dynamic";

export default async function FindFriendsPage() {
  const viewer = await requireViewer("/you/find-friends");
  const me = await db.user.findUnique({ where: { id: viewer.id }, select: { findableByEmail: true } });
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="headline text-3xl app:sr-only">Find friends</h1>
      <FindFriends />
      <ActionForm action={findableAction} submitLabel="Save" submitClassName="button button-small" className="card mt-5 p-4" resetOnSuccess={false}>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="findable" defaultChecked={Boolean(me?.findableByEmail)} className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" />
          <span>Let people who have my email address find me <span className="block text-sm text-ink-soft">Off unless you switch it on. They see your username, never your address.</span></span>
        </label>
      </ActionForm>
      <p className="mt-4 text-sm"><Link href="/you" className="link">Invite friends instead</Link></p>
    </div>
  );
}
