// Messages: a person's private conversations, the most recent first. Only the two people in a conversation can read
// it. Nothing here is public, ranked, or read by the fact-check.
import type { Metadata } from "next";
import Link from "next/link";

import { messagesFromAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { AutoRefresh } from "@/components/messages/live";
import { db } from "@/lib/db";
import { timeAgo } from "@/lib/format";
import { MESSAGES_FROM, MESSAGES_FROM_LABEL, conversationsFor } from "@/lib/messages";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Messages" };
export const dynamic = "force-dynamic";

export default async function MessagesPage() {
  const viewer = await requireViewer("/messages");
  const [conversations, me] = await Promise.all([conversationsFor(viewer.id), db.user.findUnique({ where: { id: viewer.id }, select: { messagesFrom: true } })]);
  const now = new Date();

  return (
    <div className="max-w-2xl">
      <AutoRefresh seconds={15} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="headline text-3xl">Messages</h1>
        <Link href="/messages/new" className="button button-primary">New message</Link>
      </div>
      <p className="hint mt-1">Private: only you and the person you are writing to can read a conversation.</p>

      {conversations.length ? (
        <ul className="mt-5 divide-y divide-rule border-y border-rule">
          {conversations.map((conversation) => (
            <li key={conversation.id}>
              <Link href={`/messages/${conversation.id}`} className="flex items-start justify-between gap-3 px-1 py-3 hover:bg-surface">
                <span className="min-w-0">
                  <span className={`block ${conversation.unread ? "font-bold" : "font-semibold"}`}>
                    {conversation.isGroup ? <span className="mr-1 rounded bg-surface px-1 text-xs font-normal text-ink-soft">Group</span> : null}
                    {conversation.name}
                  </span>
                  {conversation.last ? (
                    <span className={`block truncate text-sm ${conversation.unread ? "text-ink" : "text-ink-soft"}`}>
                      {conversation.last.mine ? "You: " : ""}
                      {conversation.last.text}
                    </span>
                  ) : null}
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1 text-xs text-ink-soft">
                  {conversation.last ? <time dateTime={conversation.last.at}>{timeAgo(new Date(conversation.last.at), now)}</time> : null}
                  {conversation.unread ? <span className="rounded-full bg-brand px-2 py-0.5 font-bold text-on-brand" aria-label={`${conversation.unread} new`}>{conversation.unread}</span> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="card mt-5 p-6 text-ink-soft">
          No conversations yet. Write to someone from their profile, or send them a news story from the <Link href="/news" className="link">News</Link> page.
        </div>
      )}

      <details className="mt-8">
        <summary className="link cursor-pointer">Who can message you</summary>
        <ActionForm action={messagesFromAction} submitLabel="Save" className="mt-3" submitClassName="button button-small" resetOnSuccess={false}>
          <fieldset>
            <legend className="label">Who may start a conversation with you?</legend>
            {MESSAGES_FROM.map((value) => (
              <label key={value} className="flex items-center gap-2 py-1">
                <input type="radio" name="messagesFrom" value={value} defaultChecked={(me?.messagesFrom ?? "EVERYONE") === value} /> {MESSAGES_FROM_LABEL[value]}
              </label>
            ))}
          </fieldset>
          <p className="hint mt-1">Someone you have written to can always answer you. You can block a person from inside the conversation.</p>
        </ActionForm>
      </details>
    </div>
  );
}
