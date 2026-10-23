// "Forward" (lib/messages/index.ts, forwardMessage): a message passed on to one of the person's other conversations, or to
// someone by their username. It goes marked as forwarded, never saying who wrote it first. In the app only.
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { forwardMessageAction } from "@/app/actions";
import { ActionForm } from "@/components/shell/action-form";
import { db } from "@/lib/db";
import { conversationsFor } from "@/lib/messages";
import { requireViewer } from "@/lib/accounts/session";

export const metadata: Metadata = { title: "Forward" };
export const dynamic = "force-dynamic";

export default async function ForwardPage({ searchParams }: { searchParams: Promise<{ m?: string | string[] }> }) {
  const asked = (await searchParams).m;
  const messageId = typeof asked === "string" ? asked : "";
  const viewer = await requireViewer(`/messages/forward?m=${encodeURIComponent(messageId)}`);
  // (a message in a conversation of theirs, which they have accepted, still there)
  const message = await db.message.findFirst({
    where: { id: messageId, removedAt: null, conversation: { members: { some: { userId: viewer.id, acceptedAt: { not: null } } } } },
    select: { id: true, conversationId: true, body: true, sharedTitle: true, sharedPostId: true, latitude: true, media: { select: { kind: true } } },
  });
  if (!message) notFound();
  const what = message.body.replace(/\s+/g, " ").trim().slice(0, 200)
    || message.sharedTitle
    || (message.sharedPostId ? "A post" : message.media?.kind === "AUDIO" ? "A voice message" : message.media?.kind === "VIDEO" ? "A video" : message.media?.kind === "DOCUMENT" ? "A document" : message.media ? "A photo" : message.latitude !== null ? "A place" : "A message");
  const conversations = (await conversationsFor(viewer.id)).filter((one) => one.id !== message.conversationId).slice(0, 20);

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="headline text-3xl app:sr-only">Forward</h1>
      <p className="card mt-3 p-3 text-sm app:mt-0">{what}</p>
      <ActionForm action={forwardMessageAction} submitLabel="Send" className="mt-4" resetOnSuccess={false}>
        <input type="hidden" name="messageId" value={message.id} />
        {conversations.length ? (
          <fieldset>
            <legend className="label">Send it to</legend>
            <ul className="card mt-1 divide-y divide-rule">
              {conversations.map((one) => (
                <li key={one.id}>
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3">
                    <input type="radio" name="conversationId" value={one.id} />
                    <span className="truncate">{one.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        ) : null}
        <label htmlFor="forward-to" className="label mt-4">{conversations.length ? "Or someone else (their username)" : "Send it to (their username)"}</label>
        <input id="forward-to" name="to" maxLength={31} autoComplete="off" autoCapitalize="none" spellCheck={false} className="field" />
      </ActionForm>
    </div>
  );
}
