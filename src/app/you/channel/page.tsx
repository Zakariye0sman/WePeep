// One's own broadcast channel (lib/social/channels.ts): opening it, naming it, closing it.
import type { Metadata } from "next";
import Link from "next/link";

import { closeChannelAction, openChannelAction } from "@/app/actions";
import { ActionForm } from "@/components/shell/action-form";
import { db } from "@/lib/db";
import { requireViewer } from "@/lib/accounts/session";
import { CHANNEL_ABOUT_MAX, CHANNEL_NAME_MAX } from "@/lib/social/channels";

export const metadata: Metadata = { title: "Your channel" };
export const dynamic = "force-dynamic";

export default async function YourChannelPage() {
  const viewer = await requireViewer("/you/channel");
  const channel = await db.channel.findUnique({ where: { ownerId: viewer.id }, select: { name: true, about: true, _count: { select: { members: true } } } });
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="headline text-3xl app:sr-only">Your channel</h1>
      <p className="mt-2 text-ink-soft">A broadcast channel sends your updates to the people who join it. Only you write in it; they react, and anyone can read it.</p>
      <ActionForm action={openChannelAction} submitLabel={channel ? "Save" : "Open your channel"} className="card mt-4 space-y-3 p-4" resetOnSuccess={false}>
        <div>
          <label htmlFor="channel-name" className="label">Its name</label>
          <input id="channel-name" name="name" required maxLength={CHANNEL_NAME_MAX} defaultValue={channel?.name ?? ""} className="field" />
        </div>
        <div>
          <label htmlFor="channel-about" className="label">What it is for (optional)</label>
          <textarea id="channel-about" name="about" rows={2} maxLength={CHANNEL_ABOUT_MAX} defaultValue={channel?.about ?? ""} className="field" />
        </div>
      </ActionForm>
      {channel ? (
        <>
          <p className="mt-4"><Link href={`/u/${viewer.username}/channel`} className="link">Open your channel and write in it</Link></p>
          <details className="mt-5">
            <summary className="link cursor-pointer">Close your channel</summary>
            <div className="mt-2 rounded-lg border border-rule-strong p-4">
              <p>Its updates go, and its {channel._count.members === 1 ? "1 member leaves" : `${channel._count.members} members leave`} it. This cannot be undone.</p>
              <form action={closeChannelAction} className="mt-2"><button type="submit" className="button">Close it for good</button></form>
            </div>
          </details>
        </>
      ) : null}
    </div>
  );
}
