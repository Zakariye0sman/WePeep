// One private conversation, between two people or a group. It is shown only to its members: to anyone else, it does
// not exist. A conversation its viewer has not accepted is a REQUEST: they read it (without its sender being told),
// and accept it, decline it, or block whoever sent it. A message can be reacted to, and one's own changed for a quarter
// of an hour; messages can be set to disappear; who is typing is shown; a message can be passed on ("Forward"); it can
// carry a document, a place, or, in a group, a poll (lib/messages/index.ts).
import { TickMark } from "@/components/shell/marks";
import { currentLang, serverT } from "@/lib/site/i18n-server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { addToGroupAction, answerRequestAction, archiveConversationAction, markUnreadAction, blockAction, chatPollAction, clearConversationAction, deleteMessageAction, disappearingAction, editMessageAction, leaveGroupAction, muteConversationAction, pinConversationAction, reactAction, reportMessageAction } from "@/app/actions";
import { ActionForm } from "@/components/shell/action-form";
import { Avatar } from "@/components/people/avatar";
import { LinkedText } from "@/components/posts/linked-text";
import { StayAtNewest } from "@/components/messages/live";
import { LocationCard } from "@/components/messages/location-card";
import { MessageForm } from "@/components/messages/message-form";
import { SharedCard } from "@/components/messages/shared-card";
import { TypingLine } from "@/components/messages/typing";
import { PendingMessages } from "@/components/messages/pending-messages";
import { fullDate, timeAgo } from "@/lib/site/format";
import { DISAPPEAR_HOURS, DISAPPEAR_LABEL, GROUP_MAX, REACTIONS, thread, type ShownMessage } from "@/lib/messages";
import { REMOVAL_LABEL, REMOVAL_REASONS } from "@/lib/moderation";
import { requireViewer } from "@/lib/accounts/session";
import { SwipeToReply } from "@/components/messages/swipes";
import { TranslateMessage } from "@/components/messages/translate-message";

export const metadata: Metadata = { title: "Messages" };
export const dynamic = "force-dynamic";

const nameOf = (person: { username: string | null; displayName: string | null }) => person.displayName || (person.username ? `@${person.username}` : "Someone");

/** A poll asked in the group: each answer, how many chose it and who (the group sees that); a tap answers, changes or takes back. */
async function ChatPoll({ message }: { message: ShownMessage & { poll: NonNullable<ShownMessage["poll"]> } }) {
  const t = await serverT();
  const { poll } = message;
  return (
    <div className="mt-2 space-y-1.5" data-chat-poll>
      {poll.options.map((option) => (
        <form key={option.id} action={chatPollAction} data-acts>
          <input type="hidden" name="messageId" value={message.id} />
          <input type="hidden" name="optionId" value={option.id} />
          <button type="submit" className="relative block w-full overflow-hidden rounded-2xl bg-surface bg-paper px-3 py-2 text-left text-sm text-ink" aria-pressed={option.mine}>
            <span className="absolute inset-y-0 left-0 bg-brand/15" style={{ width: `${poll.total ? Math.round((option.count / poll.total) * 100) : 0}%` }} aria-hidden="true" />
            <span className="relative flex justify-between gap-3">
              <span className={option.mine ? "font-semibold" : ""}>{option.mine ? <><TickMark />{" "}</> : ""}{option.text}</span>
              <span className="tabular-nums">{option.count}</span>
            </span>
            {option.who.length ? <span className="relative mt-0.5 block text-xs text-ink-soft">{option.who.join(", ")}</span> : null}
          </button>
        </form>
      ))}
      <p className="text-xs opacity-80">{poll.total === 1 ? t("1 answer · the group sees who chose what") : t("{count} answers · the group sees who chose what", { count: poll.total })}</p>
    </div>
  );
}

export default async function ConversationPage({ params, searchParams }: PageProps<"/messages/[id]">) {
  const { id } = await params;
  const query = await searchParams;
  const viewer = await requireViewer(`/messages/${id}`);
  const [t, lang] = await Promise.all([serverT(), currentLang()]);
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
  const activity = conversation.activity ? (conversation.activity.now ? t("Active now") : conversation.activity.at ? t("Active {when}", { when: timeAgo(new Date(conversation.activity.at), now, lang) }) : null) : null;
  // (a message set to disappear is not passed on: lib/messages/index.ts, forwardMessage)
  const disappears = (message: ShownMessage) => Boolean(conversation.disappearing && new Date(message.at) >= new Date(conversation.disappearing.since));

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
            <summary className="button button-small button-quiet cursor-pointer list-none" aria-label={t("More about this conversation")}>
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="currentColor">
                <circle cx="5" cy="12" r="1.8" />
                <circle cx="12" cy="12" r="1.8" />
                <circle cx="19" cy="12" r="1.8" />
              </svg>
            </summary>
            <div className="absolute right-0 z-10 mt-1 w-56 space-y-1 rounded-2xl bg-surface p-2 shadow-lg">
              <form action={muteConversationAction}>
                <input type="hidden" name="conversationId" value={conversation.id} />
                <input type="hidden" name="mute" value={conversation.muted ? "no" : "yes"} />
                <button type="submit" className="button button-small button-quiet w-full justify-start">{conversation.muted ? t("Unmute") : t("Mute")}</button>
              </form>
              <form action={pinConversationAction}>
                <input type="hidden" name="conversationId" value={conversation.id} />
                <input type="hidden" name="pin" value={conversation.pinned ? "no" : "yes"} />
                <button type="submit" className="button button-small button-quiet w-full justify-start">{conversation.pinned ? t("Unpin") : t("Pin to the top")}</button>
              </form>
              <form action={archiveConversationAction}>
                <input type="hidden" name="conversationId" value={conversation.id} />
                <input type="hidden" name="archive" value={conversation.archived ? "no" : "yes"} />
                <button type="submit" className="button button-small button-quiet w-full justify-start">{conversation.archived ? t("Back to the inbox") : t("Archive")}</button>
              </form>
              {/* (as Instagram and WhatsApp let one: its latest message counts as new again, back in the Inbox) */}
              <form action={markUnreadAction}>
                <input type="hidden" name="conversationId" value={conversation.id} />
                <button type="submit" className="button button-small button-quiet w-full justify-start" data-mark-unread>{t("Mark as unread")}</button>
              </form>
              <form action={clearConversationAction}>
                <input type="hidden" name="conversationId" value={conversation.id} />
                <button type="submit" className="button button-small button-quiet w-full justify-start">{t("Delete conversation")}</button>
              </form>
              {/* (disappearing messages, for everyone in it: the messages sent from now on go after this long) */}
              <form action={disappearingAction} className="px-2 py-1">
                <input type="hidden" name="conversationId" value={conversation.id} />
                <label htmlFor="disappear" className="block text-sm font-semibold">{t("Disappearing messages")}</label>
                <span className="mt-1 flex gap-2">
                  <select id="disappear" name="hours" defaultValue={conversation.disappearing?.hours ?? ""} className="field py-1 text-sm">
                    <option value="">{t("Off")}</option>
                    {DISAPPEAR_HOURS.map((hours) => <option key={hours} value={hours}>{t(DISAPPEAR_LABEL[hours])}</option>)}
                  </select>
                  <button type="submit" className="button button-small">{t("Set")}</button>
                </span>
              </form>
              {!isGroup && other ? (
                <form action={blockAction}>
                  <input type="hidden" name="userId" value={other.id} />
                  <input type="hidden" name="block" value={conversation.blockedByMe ? "no" : "yes"} />
                  <input type="hidden" name="returnTo" value={here} />
                  <button type="submit" className="button button-small button-quiet w-full justify-start">{conversation.blockedByMe ? t("Unblock") : t("Block")}</button>
                </form>
              ) : null}
              <p className="hint px-2 pb-1">{t("Deleting removes it from your inbox only.")}</p>
            </div>
          </details>
        ) : null}
      </div>
      {isGroup && !pending ? (
        <details className="mt-1 text-sm">
          <summary className="cursor-pointer text-ink-soft">{t("A group of {count}: you, {names}", { count: members.length + 1, names: members.map(nameOf).join(", ") })}</summary>
          <div className="mt-2 space-y-3 rounded-2xl bg-surface p-3">
            <ul className="flex flex-wrap gap-2">
              {members.map((member) => (
                <li key={member.id}>{member.username ? <Link href={`/u/${member.username}`} className="link">{nameOf(member)}</Link> : nameOf(member)}</li>
              ))}
            </ul>
            {members.length + 1 < GROUP_MAX ? (
              <ActionForm action={addToGroupAction} submitLabel={t("Add")} submitClassName="button button-small">
                <input type="hidden" name="conversationId" value={conversation.id} />
                <label htmlFor="add-username" className="label">{t("Add someone (their username)")}</label>
                <input id="add-username" name="username" required maxLength={31} autoComplete="off" autoCapitalize="none" spellCheck={false} className="field" />
              </ActionForm>
            ) : null}
            <form action={leaveGroupAction}>
              <input type="hidden" name="conversationId" value={conversation.id} />
              <button type="submit" className="button button-small button-quiet">{t("Leave this group")}</button>
            </form>
          </div>
        </details>
      ) : null}

      {conversation.disappearing ? (
        <p className="mt-3 rounded-2xl bg-surface px-3 py-2 text-sm text-ink-soft" data-disappearing>
          {t("Messages sent since {since} disappear {after} after they are sent. Set by {who}.", { since: fullDate(new Date(conversation.disappearing.since)), after: t(DISAPPEAR_LABEL[conversation.disappearing.hours as (typeof DISAPPEAR_HOURS)[number]] ?? `${conversation.disappearing.hours} hours`), who: conversation.disappearing.by })}
        </p>
      ) : null}

      <ol className="mt-4 space-y-3" aria-label={t("Messages")}>
        {messages.map((message) => (
          <li key={message.id} id={`m-${message.id}`} className={`flex scroll-mt-24 ${message.mine ? "justify-end" : "justify-start"}`}>
            {/* (swiped to the right, answered, as its Reply does: components/messages/swipes.tsx) */}
            <SwipeToReply reply={!pending && !message.removed && !conversation.closed ? `${here}?reply=${message.id}#message-body` : null} className={`max-w-[85%] rounded-2xl px-4 py-2 ${message.mine ? "bg-brand text-on-brand" : "border border-rule bg-surface"}`}>
              {isGroup && !message.mine ? <p className="text-xs font-semibold">{nameOf(message.from)}</p> : <p className="sr-only">{message.mine ? t("You") : nameOf(message.from)}:</p>}
              {message.forwarded ? <p className="mb-1 text-xs italic opacity-80">{t("Forwarded")}</p> : null}
              {message.replyTo ? (
                <a href={`#m-${message.replyTo.id}`} className={`mb-1 block truncate border-l-2 pl-2 text-xs ${message.mine ? "border-on-brand/60 text-on-brand/85" : "border-rule-strong text-ink-soft"}`}>
                  <span className="font-semibold">{message.replyTo.mine ? t("You") : message.replyTo.from}:</span> {message.replyTo.text}
                </a>
              ) : null}
              {message.removed ? <p className="italic opacity-80">{t("This message was removed by a moderator after it was reported.")}</p> : null}
              {message.photo ? (
                <a href={`/media/${message.photo.id}`} target="_blank" rel="noopener noreferrer" className="mb-2 block">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a photo sent in this conversation, served by this site to its members only */}
                  <img src={`/media/${message.photo.id}`} alt={message.photo.alt ?? t("A photo")} loading="lazy" className="max-h-72 rounded-lg" />
                </a>
              ) : null}
              {message.video ? (
                <video src={`/media/${message.video.id}`} controls playsInline preload="metadata" className="mb-2 max-h-72 w-full rounded-lg bg-black" aria-label={t("A video")} />
              ) : null}
              {message.voice ? <audio src={`/media/${message.voice.id}`} controls preload="metadata" className="mb-2 w-64 max-w-full" aria-label={t("A voice message")} /> : null}
              {message.document ? (
                <a href={`/media/${message.document.id}`} target="_blank" rel="noopener noreferrer" className="mb-2 flex items-center gap-2 underline" data-document>
                  <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M14 3H6v18h12V7z" /><path d="M14 3v4h4M9 13h6M9 17h6" /></svg>
                  <span>{t("A document")}</span> <span className="text-xs">PDF</span>
                </a>
              ) : null}
              {message.location ? <LocationCard latitude={message.location.latitude} longitude={message.location.longitude} label={message.location.label} /> : null}
              {message.article || message.post ? <div className={message.body ? "mb-2" : ""}><SharedCard article={message.article} post={message.post} /></div> : null}
              {message.body ? (
                <p className="whitespace-pre-wrap break-words">
                  {/* (in a request, an address is shown as written and is not a link) */}
                  {pending && !message.mine ? message.body : <LinkedText text={message.body} />}
                </p>
              ) : null}
              {message.poll ? <ChatPoll message={{ ...message, poll: message.poll }} /> : null}
              {message.held ? <p className="text-sm italic opacity-80">{t("Sent with {what}: accept to see it.", { what: message.held })}</p> : null}
              {message.reactions.length ? (
                <p className="mt-1 flex flex-wrap gap-1" aria-label={t("Reactions")}>
                  {message.reactions.map((one) => (
                    <span key={one.emoji} className={`rounded-full px-2 py-0.5 text-sm ${one.mine ? (message.mine ? "bg-on-brand/25" : "bg-brand/20") : message.mine ? "bg-on-brand/10" : "bg-paper"}`}>
                      {one.emoji} {one.count}
                      {one.mine ? <span className="sr-only">{t(" (yours)")}</span> : null}
                    </span>
                  ))}
                </p>
              ) : null}
              <div className={`mt-1 flex flex-wrap items-center justify-end gap-3 text-xs ${message.mine ? "text-on-brand/80" : "text-ink-soft"}`}>
                <time dateTime={message.at} title={fullDate(new Date(message.at))}>{timeAgo(new Date(message.at), now, lang)}</time>
                {message.editedAt ? <span title={fullDate(new Date(message.editedAt))}>{t("Edited")}</span> : null}
                {!pending && !message.removed ? (
                  <details className="text-left" data-acts>
                    <summary className="cursor-pointer underline">{t("React")}</summary>
                    <span className="mt-1 flex gap-1 rounded-full border border-rule bg-raised p-1 text-ink shadow-sm">
                      {REACTIONS.map((emoji) => (
                        <form key={emoji} action={reactAction}>
                          <input type="hidden" name="messageId" value={message.id} />
                          <input type="hidden" name="emoji" value={emoji} />
                          <button type="submit" className="rounded-full px-1.5 py-0.5 text-lg hover:bg-surface" aria-label={t("React {emoji}", { emoji })} aria-pressed={message.reactions.some((one) => one.emoji === emoji && one.mine)}>{emoji}</button>
                        </form>
                      ))}
                    </span>
                  </details>
                ) : null}
                {/* (someone else's words in the reader's language, when they ask: components/messages/translate-message.tsx) */}
                {!message.mine && !message.removed && message.body ? <TranslateMessage messageId={message.id} /> : null}
                {message.editable ? (
                  <details className="text-left" data-acts>
                    <summary className="cursor-pointer underline">{t("Edit")}</summary>
                    <div className="mt-2 w-64 rounded-2xl bg-surface p-3 text-sm text-ink">
                      <ActionForm action={editMessageAction} submitLabel={t("Save")} submitClassName="button button-small" resetOnSuccess={false}>
                        <input type="hidden" name="messageId" value={message.id} />
                        <label htmlFor={`edit-${message.id}`} className="sr-only">{t("The message")}</label>
                        <textarea id={`edit-${message.id}`} name="body" required rows={3} defaultValue={message.body} className="field" />
                      </ActionForm>
                    </div>
                  </details>
                ) : null}
                {message === lastMine && !isGroup ? <span>{seen ? t("Seen") : t("Sent")}</span> : null}
                {!pending && !message.removed && !conversation.closed ? (
                  <Link href={`${here}?reply=${message.id}#message-body`} className="underline hover:no-underline" data-acts>{t("Reply")}</Link>
                ) : null}
                {!pending && !message.removed && !message.poll && !disappears(message) ? (
                  <Link href={`/messages/forward?m=${message.id}`} className="underline hover:no-underline" data-acts>{t("Forward")}</Link>
                ) : null}
                {message.mine ? (
                  <form action={deleteMessageAction}>
                    <input type="hidden" name="messageId" value={message.id} />
                    <button type="submit" className="underline hover:no-underline" aria-label={t("Delete this message")}>{t("Delete")}</button>
                  </form>
                ) : !message.removed ? (
                  <details className="text-left">
                    <summary className="cursor-pointer underline">{t("Report")}</summary>
                    <div className="mt-2 w-64 rounded-2xl bg-surface p-3 text-sm text-ink">
                      <ActionForm action={reportMessageAction} submitLabel={t("Report this message")} submitClassName="button button-small">
                        <input type="hidden" name="messageId" value={message.id} />
                        <label htmlFor={`kind-${message.id}`} className="label">{t("What is wrong with it?")}</label>
                        <select id={`kind-${message.id}`} name="kind" className="field">
                          {REMOVAL_REASONS.map((reason) => <option key={reason} value={reason}>{t(REMOVAL_LABEL[reason])}</option>)}
                        </select>
                        <label htmlFor={`reason-${message.id}`} className="label mt-2">{t("What should a moderator know?")}</label>
                        <textarea id={`reason-${message.id}`} name="reason" required minLength={10} maxLength={1000} rows={2} className="field" />
                        <p className="hint mt-1">{t("A moderator will see this message, and only this one.")}</p>
                      </ActionForm>
                    </div>
                  </details>
                ) : null}
              </div>
            </SwipeToReply>
          </li>
        ))}
      </ol>
      {/* (what was written here with no connection, waiting to send, with a clock: components/messages/pending-messages.tsx) */}
      <PendingMessages conversationId={conversation.id} />
      {messages.length === 0 ? <p className="mt-4 text-ink-soft">{t("No messages here.")}</p> : null}
      <StayAtNewest count={messages.length} />

      <div className="sticky bottom-0 mt-4 border-t border-rule bg-paper pb-3 pt-1">
        {!pending ? <TypingLine conversationId={conversation.id} names={Object.fromEntries(members.map((member) => [member.id, nameOf(member)]))} /> : null}
        {pending ? (
          // a request: nothing is sent back, and nobody is told it was read, until it is accepted
          <div role="group" aria-label={t("This is a message request")}>
            <p className="font-semibold">{isGroup ? t("You were added to this group by someone you do not follow.") : t("{name} is not someone you follow.", { name: conversation.name })}</p>
            <div className="mt-2 flex flex-wrap gap-2" data-acts>
              <form action={answerRequestAction}>
                <input type="hidden" name="conversationId" value={conversation.id} />
                <input type="hidden" name="answer" value="accept" />
                <button type="submit" className="button button-primary">{t("Accept")}</button>
              </form>
              <form action={answerRequestAction}>
                <input type="hidden" name="conversationId" value={conversation.id} />
                <input type="hidden" name="answer" value="decline" />
                <button type="submit" className="button">{t("Decline")}</button>
              </form>
              {!isGroup && other ? (
                <form action={blockAction}>
                  <input type="hidden" name="userId" value={other.id} />
                  <input type="hidden" name="block" value="yes" />
                  <input type="hidden" name="request" value={conversation.id} />
                  <button type="submit" className="button button-quiet">{t("Block")}</button>
                </form>
              ) : null}
            </div>
            <p className="hint mt-2">{t("They are not told you have seen this.")}</p>
          </div>
        ) : conversation.closed ? (
          <p role="status" className="text-ink-soft">{conversation.closed}</p>
        ) : conversation.awaiting && conversation.awaiting.left === 0 ? (
          <p role="status" className="text-ink-soft">{t("They have not accepted your request yet. You can write again once they do.")}</p>
        ) : (
          <>
            {conversation.awaiting ? (
              <p role="status" className="hint mb-2">{conversation.awaiting.left === 1 ? t("A request until they accept: you can send 1 more message meanwhile.") : t("A request until they accept: you can send {count} more messages meanwhile.", { count: conversation.awaiting.left })}</p>
            ) : null}
            <MessageForm conversationId={conversation.id} group={isGroup} autoFocus replyTo={answering ? { id: answering.id, from: answering.mine ? t("You") : nameOf(answering.from), text: answering.body || t("A message"), cancel: here } : undefined} />
          </>
        )}
      </div>
    </div>
  );
}
