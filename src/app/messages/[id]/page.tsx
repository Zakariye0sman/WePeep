// One private conversation. It is shown only to its two members: to anyone else, it does not exist.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { blockAction, deleteMessageAction } from "@/app/actions";
import { AutoRefresh, StayAtNewest } from "@/components/messages/live";
import { MessageForm } from "@/components/messages/message-form";
import { SharedCard } from "@/components/messages/shared-card";
import { fullDate, timeAgo } from "@/lib/format";
import { thread } from "@/lib/messages";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Messages" };
export const dynamic = "force-dynamic";

export default async function ConversationPage({ params }: PageProps<"/messages/[id]">) {
  const { id } = await params;
  const viewer = await requireViewer(`/messages/${id}`);
  const conversation = await thread(viewer.id, id);
  if (!conversation) notFound();
  const { other, messages } = conversation;
  const now = new Date();
  const name = other ? other.displayName || `@${other.username}` : "Someone who has left Prosophic";

  return (
    <div className="max-w-2xl">
      <AutoRefresh seconds={8} />
      <p className="text-sm"><Link href="/messages" className="link">← Messages</Link></p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="headline text-2xl">
          {other?.username ? <Link href={`/u/${other.username}`} className="hover:underline">{name}</Link> : name}
        </h1>
        {other ? (
          <form action={blockAction}>
            <input type="hidden" name="userId" value={other.id} />
            <input type="hidden" name="block" value={conversation.blockedByMe ? "no" : "yes"} />
            <button type="submit" className="button button-small button-quiet">{conversation.blockedByMe ? "Unblock" : "Block"}</button>
          </form>
        ) : null}
      </div>
      <p className="hint">Private: only the two of you can read this.</p>

      <ol className="mt-4 space-y-3" aria-label="Messages">
        {messages.map((message) => (
          <li key={message.id} className={`flex ${message.mine ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2 ${message.mine ? "bg-brand text-on-brand" : "border border-rule bg-surface"}`}>
              <p className="sr-only">{message.mine ? "You" : name}:</p>
              {message.article || message.post ? <div className={message.body ? "mb-2" : ""}><SharedCard article={message.article} post={message.post} /></div> : null}
              {message.body ? <p className="whitespace-pre-wrap break-words">{message.body}</p> : null}
              <div className={`mt-1 flex items-center justify-end gap-3 text-xs ${message.mine ? "text-on-brand/80" : "text-ink-soft"}`}>
                <time dateTime={message.at} title={fullDate(new Date(message.at))}>{timeAgo(new Date(message.at), now)}</time>
                {message.mine ? (
                  <form action={deleteMessageAction}>
                    <input type="hidden" name="messageId" value={message.id} />
                    <button type="submit" className="underline hover:no-underline" aria-label="Delete this message">Delete</button>
                  </form>
                ) : null}
              </div>
            </div>
          </li>
        ))}
      </ol>
      {messages.length === 0 ? <p className="mt-4 text-ink-soft">No messages here.</p> : null}
      <StayAtNewest count={messages.length} />

      <div className="sticky bottom-0 mt-4 border-t border-rule bg-paper pb-3 pt-3">
        {conversation.closed ? <p role="status" className="text-ink-soft">{conversation.closed}</p> : <MessageForm conversationId={conversation.id} autoFocus />}
      </div>
    </div>
  );
}
