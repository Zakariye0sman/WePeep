// One private conversation, between two people or a group. It is shown only to its members: to anyone else, it does
// not exist.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { addToGroupAction, blockAction, deleteMessageAction, leaveGroupAction, reportMessageAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { AutoRefresh, StayAtNewest } from "@/components/messages/live";
import { MessageForm } from "@/components/messages/message-form";
import { SharedCard } from "@/components/messages/shared-card";
import { fullDate, timeAgo } from "@/lib/format";
import { GROUP_MAX, thread } from "@/lib/messages";
import { REMOVAL_LABEL, REMOVAL_REASONS } from "@/lib/moderation";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Messages" };
export const dynamic = "force-dynamic";

const nameOf = (person: { username: string | null; displayName: string | null }) => person.displayName || (person.username ? `@${person.username}` : "Someone");

export default async function ConversationPage({ params }: PageProps<"/messages/[id]">) {
  const { id } = await params;
  const viewer = await requireViewer(`/messages/${id}`);
  const conversation = await thread(viewer.id, id);
  if (!conversation) notFound();
  const { other, messages, isGroup, members } = conversation;
  const now = new Date();

  return (
    <div className="max-w-2xl">
      <AutoRefresh seconds={8} />
      <p className="text-sm"><Link href="/messages" className="link">← Messages</Link></p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="headline text-2xl">
          {!isGroup && other?.username ? <Link href={`/u/${other.username}`} className="hover:underline">{conversation.name}</Link> : conversation.name}
        </h1>
        {!isGroup && other ? (
          <form action={blockAction}>
            <input type="hidden" name="userId" value={other.id} />
            <input type="hidden" name="block" value={conversation.blockedByMe ? "no" : "yes"} />
            <button type="submit" className="button button-small button-quiet">{conversation.blockedByMe ? "Unblock" : "Block"}</button>
          </form>
        ) : null}
      </div>
      {isGroup ? (
        <details className="mt-1 text-sm">
          <summary className="cursor-pointer text-ink-soft">A group of {members.length + 1}: you, {members.map(nameOf).join(", ")}</summary>
          <div className="mt-2 space-y-3 rounded-lg border border-rule p-3">
            <ul className="flex flex-wrap gap-2">
              {members.map((member) => (
                <li key={member.id}>{member.username ? <Link href={`/u/${member.username}`} className="link">{nameOf(member)}</Link> : nameOf(member)}</li>
              ))}
            </ul>
            {members.length + 1 < GROUP_MAX ? (
              <ActionForm action={addToGroupAction} submitLabel="Add" submitClassName="button button-small">
                <input type="hidden" name="conversationId" value={conversation.id} />
                <label htmlFor="add-username" className="label">Add someone (their username)</label>
                <input id="add-username" name="username" required maxLength={31} autoComplete="off" autoCapitalize="none" spellCheck={false} className="field" />
              </ActionForm>
            ) : null}
            <form action={leaveGroupAction}>
              <input type="hidden" name="conversationId" value={conversation.id} />
              <button type="submit" className="button button-small button-quiet">Leave this group</button>
            </form>
            <p className="hint">To stop seeing someone&apos;s messages here, block them from their two-person conversation or their profile&apos;s Message page.</p>
          </div>
        </details>
      ) : null}
      <p className="hint">Private: only the people in this conversation can read it.</p>

      <ol className="mt-4 space-y-3" aria-label="Messages">
        {messages.map((message) => (
          <li key={message.id} className={`flex ${message.mine ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2 ${message.mine ? "bg-brand text-on-brand" : "border border-rule bg-surface"}`}>
              {isGroup && !message.mine ? <p className="text-xs font-semibold">{nameOf(message.from)}</p> : <p className="sr-only">{message.mine ? "You" : nameOf(message.from)}:</p>}
              {message.removed ? <p className="italic opacity-80">This message was removed by a moderator after it was reported.</p> : null}
              {message.photo ? (
                <a href={`/media/${message.photo.id}`} target="_blank" rel="noopener noreferrer" className="mb-2 block">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a photo sent in this conversation, served by this site to its members only */}
                  <img src={`/media/${message.photo.id}`} alt={message.photo.alt ?? "A photo"} loading="lazy" className="max-h-72 rounded-lg" />
                </a>
              ) : null}
              {message.article || message.post ? <div className={message.body ? "mb-2" : ""}><SharedCard article={message.article} post={message.post} /></div> : null}
              {message.body ? <p className="whitespace-pre-wrap break-words">{message.body}</p> : null}
              <div className={`mt-1 flex flex-wrap items-center justify-end gap-3 text-xs ${message.mine ? "text-on-brand/80" : "text-ink-soft"}`}>
                <time dateTime={message.at} title={fullDate(new Date(message.at))}>{timeAgo(new Date(message.at), now)}</time>
                {message.mine ? (
                  <form action={deleteMessageAction}>
                    <input type="hidden" name="messageId" value={message.id} />
                    <button type="submit" className="underline hover:no-underline" aria-label="Delete this message">Delete</button>
                  </form>
                ) : !message.removed ? (
                  <details className="text-left">
                    <summary className="cursor-pointer underline">Report</summary>
                    <div className="mt-2 w-64 rounded-lg border border-rule bg-raised p-3 text-sm text-ink">
                      <ActionForm action={reportMessageAction} submitLabel="Report this message" submitClassName="button button-small">
                        <input type="hidden" name="messageId" value={message.id} />
                        <label htmlFor={`kind-${message.id}`} className="label">What is wrong with it?</label>
                        <select id={`kind-${message.id}`} name="kind" className="field">
                          {REMOVAL_REASONS.map((reason) => <option key={reason} value={reason}>{REMOVAL_LABEL[reason]}</option>)}
                        </select>
                        <label htmlFor={`reason-${message.id}`} className="label mt-2">What should a moderator know?</label>
                        <textarea id={`reason-${message.id}`} name="reason" required minLength={10} maxLength={1000} rows={2} className="field" />
                        <p className="hint mt-1">A moderator will see this message, and only this one.</p>
                      </ActionForm>
                    </div>
                  </details>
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
