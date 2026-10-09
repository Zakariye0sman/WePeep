// One private conversation, between two people or a group. It is shown only to its members: to anyone else, it does
// not exist. A conversation its viewer has not accepted is a REQUEST: they read it (without its sender being told),
// and accept it, decline it, or block whoever sent it.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { addToGroupAction, answerRequestAction, blockAction, clearConversationAction, deleteMessageAction, leaveGroupAction, muteConversationAction, reportMessageAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Avatar } from "@/components/avatar";
import { LinkedText } from "@/components/linked-text";
import { StayAtNewest } from "@/components/messages/live";
import { MessageForm } from "@/components/messages/message-form";
import { SharedCard } from "@/components/messages/shared-card";
import { fullDate, plural, timeAgo } from "@/lib/format";
import { GROUP_MAX, thread } from "@/lib/messages";
import { REMOVAL_LABEL, REMOVAL_REASONS } from "@/lib/moderation";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Messages" };
export const dynamic = "force-dynamic";

const nameOf = (person: { username: string | null; displayName: string | null }) => person.displayName || (person.username ? `@${person.username}` : "Someone");

export default async function ConversationPage({ params, searchParams }: PageProps<"/messages/[id]">) {
  const { id } = await params;
  const query = await searchParams;
  const viewer = await requireViewer(`/messages/${id}`);
  const conversation = await thread(viewer.id, id);
  if (!conversation) notFound();
  const { other, messages, isGroup, members, pending } = conversation;
  const now = new Date();
  const here = `/messages/${conversation.id}`;
  // the message being answered, if one was chosen ("Reply" under it)
  const asked = Array.isArray(query.reply) ? query.reply[0] : query.reply;
  const answering = asked && !pending ? messages.find((message) => message.id === asked && !message.removed) ?? null : null;
  // what the last message the viewer sent has come to: sent, or (where both people allow it) seen
  const lastMine = [...messages].reverse().find((message) => message.mine) ?? null;
  const seen = Boolean(lastMine && conversation.seenUpTo && new Date(lastMine.at) <= new Date(conversation.seenUpTo));
  const activity = conversation.activity ? (conversation.activity.now ? "Active now" : conversation.activity.at ? `Active ${timeAgo(new Date(conversation.activity.at), now)}` : null) : null;

  return (
    <div className="max-w-2xl">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar person={other ?? { displayName: conversation.name }} size={44} />
          <div className="min-w-0">
            <h1 className="headline truncate text-2xl">
              {!isGroup && other?.username ? <Link href={`/u/${other.username}`} className="hover:underline">{conversation.name}</Link> : conversation.name}
            </h1>
            {activity ? <p className="text-sm text-ink-soft">{activity}</p> : null}
          </div>
        </div>
        {!pending ? (
          <details className="relative shrink-0">
            <summary className="button button-small button-quiet cursor-pointer list-none" aria-label="More about this conversation">
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="currentColor">
                <circle cx="5" cy="12" r="1.8" />
                <circle cx="12" cy="12" r="1.8" />
                <circle cx="19" cy="12" r="1.8" />
              </svg>
            </summary>
            <div className="absolute right-0 z-10 mt-1 w-56 space-y-1 rounded-lg border border-rule bg-raised p-2 shadow-lg">
              <form action={muteConversationAction}>
                <input type="hidden" name="conversationId" value={conversation.id} />
                <input type="hidden" name="mute" value={conversation.muted ? "no" : "yes"} />
                <button type="submit" className="button button-small button-quiet w-full justify-start">{conversation.muted ? "Unmute" : "Mute"}</button>
              </form>
              <form action={clearConversationAction}>
                <input type="hidden" name="conversationId" value={conversation.id} />
                <button type="submit" className="button button-small button-quiet w-full justify-start">Delete conversation</button>
              </form>
              {!isGroup && other ? (
                <form action={blockAction}>
                  <input type="hidden" name="userId" value={other.id} />
                  <input type="hidden" name="block" value={conversation.blockedByMe ? "no" : "yes"} />
                  <input type="hidden" name="returnTo" value={here} />
                  <button type="submit" className="button button-small button-quiet w-full justify-start">{conversation.blockedByMe ? "Unblock" : "Block"}</button>
                </form>
              ) : null}
              <p className="hint px-2 pb-1">Deleting removes it from your inbox only.</p>
            </div>
          </details>
        ) : null}
      </div>
      {isGroup && !pending ? (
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
          </div>
        </details>
      ) : null}

      <ol className="mt-4 space-y-3" aria-label="Messages">
        {messages.map((message) => (
          <li key={message.id} id={`m-${message.id}`} className={`flex scroll-mt-24 ${message.mine ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2 ${message.mine ? "bg-brand text-on-brand" : "border border-rule bg-surface"}`}>
              {isGroup && !message.mine ? <p className="text-xs font-semibold">{nameOf(message.from)}</p> : <p className="sr-only">{message.mine ? "You" : nameOf(message.from)}:</p>}
              {message.replyTo ? (
                <a href={`#m-${message.replyTo.id}`} className={`mb-1 block truncate border-l-2 pl-2 text-xs ${message.mine ? "border-on-brand/60 text-on-brand/85" : "border-rule-strong text-ink-soft"}`}>
                  <span className="font-semibold">{message.replyTo.mine ? "You" : message.replyTo.from}:</span> {message.replyTo.text}
                </a>
              ) : null}
              {message.removed ? <p className="italic opacity-80">This message was removed by a moderator after it was reported.</p> : null}
              {message.photo ? (
                <a href={`/media/${message.photo.id}`} target="_blank" rel="noopener noreferrer" className="mb-2 block">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a photo sent in this conversation, served by this site to its members only */}
                  <img src={`/media/${message.photo.id}`} alt={message.photo.alt ?? "A photo"} loading="lazy" className="max-h-72 rounded-lg" />
                </a>
              ) : null}
              {message.article || message.post ? <div className={message.body ? "mb-2" : ""}><SharedCard article={message.article} post={message.post} /></div> : null}
              {message.body ? (
                <p className="whitespace-pre-wrap break-words">
                  {/* (in a request, an address is shown as written and is not a link) */}
                  {pending && !message.mine ? message.body : <LinkedText text={message.body} />}
                </p>
              ) : null}
              {message.held ? <p className="text-sm italic opacity-80">Sent with {message.held}: accept to see it.</p> : null}
              <div className={`mt-1 flex flex-wrap items-center justify-end gap-3 text-xs ${message.mine ? "text-on-brand/80" : "text-ink-soft"}`}>
                <time dateTime={message.at} title={fullDate(new Date(message.at))}>{timeAgo(new Date(message.at), now)}</time>
                {message === lastMine && !isGroup ? <span>{seen ? "Seen" : "Sent"}</span> : null}
                {!pending && !message.removed && !conversation.closed ? (
                  <Link href={`${here}?reply=${message.id}#message-body`} className="underline hover:no-underline" data-acts>Reply</Link>
                ) : null}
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
        {pending ? (
          // a request: nothing is sent back, and nobody is told it was read, until it is accepted
          <div role="group" aria-label="This is a message request">
            <p className="font-semibold">{isGroup ? "You were added to this group by someone you do not follow." : `${conversation.name} is not someone you follow.`}</p>
            <div className="mt-2 flex flex-wrap gap-2" data-acts>
              <form action={answerRequestAction}>
                <input type="hidden" name="conversationId" value={conversation.id} />
                <input type="hidden" name="answer" value="accept" />
                <button type="submit" className="button button-primary">Accept</button>
              </form>
              <form action={answerRequestAction}>
                <input type="hidden" name="conversationId" value={conversation.id} />
                <input type="hidden" name="answer" value="decline" />
                <button type="submit" className="button">Decline</button>
              </form>
              {!isGroup && other ? (
                <form action={blockAction}>
                  <input type="hidden" name="userId" value={other.id} />
                  <input type="hidden" name="block" value="yes" />
                  <input type="hidden" name="request" value={conversation.id} />
                  <button type="submit" className="button button-quiet">Block</button>
                </form>
              ) : null}
            </div>
            <p className="hint mt-2">They are not told you have seen this.</p>
          </div>
        ) : conversation.closed ? (
          <p role="status" className="text-ink-soft">{conversation.closed}</p>
        ) : conversation.awaiting && conversation.awaiting.left === 0 ? (
          <p role="status" className="text-ink-soft">They have not accepted your request yet. You can write again once they do.</p>
        ) : (
          <>
            {conversation.awaiting ? (
              <p role="status" className="hint mb-2">A request until they accept: you can send {plural(conversation.awaiting.left, "more message")} meanwhile.</p>
            ) : null}
            <MessageForm conversationId={conversation.id} autoFocus replyTo={answering ? { id: answering.id, from: answering.mine ? "You" : nameOf(answering.from), text: answering.body || "A message", cancel: here } : undefined} />
          </>
        )}
      </div>
    </div>
  );
}
