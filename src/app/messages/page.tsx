// Messages: a person's private conversations, the most recent first, and the requests waiting for them (messages
// from people they do not follow, which they accept, decline or block). Only the people in a conversation can read
// it. Nothing here is public, ranked, or read by the fact-check.
import type { Metadata } from "next";
import Link from "next/link";

import { Avatar } from "@/components/avatar";
import { timeAgo } from "@/lib/format";
import { SEARCH_MESSAGES_MAX, archivedCount, conversationsFor, requestCount } from "@/lib/messages";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Messages" };
export const dynamic = "force-dynamic";

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function MessagesPage({ searchParams }: PageProps<"/messages">) {
  const query = await searchParams;
  const viewer = await requireViewer("/messages");
  const requests = one(query.box) === "requests";
  const archived = one(query.box) === "archived";
  const looked = one(query.q).replace(/\s+/g, " ").trim().slice(0, SEARCH_MESSAGES_MAX);
  const [conversations, waiting, putAway] = await Promise.all([conversationsFor(viewer.id, { box: requests ? "requests" : archived ? "archived" : "inbox", query: looked }), requestCount(viewer.id), archivedCount(viewer.id)]);
  const now = new Date();

  return (
    <div className="max-w-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="headline text-3xl">Messages</h1>
        <Link href="/messages/new" className="button button-primary">New message</Link>
      </div>

      <form action="/messages" role="search" className="mt-4 flex gap-2">
        {requests || archived ? <input type="hidden" name="box" value={requests ? "requests" : "archived"} /> : null}
        <label htmlFor="find-conversation" className="sr-only">Search your conversations</label>
        <input id="find-conversation" name="q" type="search" defaultValue={looked} maxLength={SEARCH_MESSAGES_MAX} placeholder="Search your conversations" className="field min-w-0 flex-1" />
        <button type="submit" className="button">Search</button>
      </form>

      {waiting > 0 || requests || putAway > 0 || archived ? (
        <nav aria-label="Which messages" className="mt-4 flex border-b border-rule">
          <Link href="/messages" className="tab" aria-current={requests || archived ? undefined : "page"}>Inbox</Link>
          {waiting > 0 || requests ? (
            <Link href="/messages?box=requests" className="tab" aria-current={requests ? "page" : undefined}>
              Requests{waiting ? <span className="ml-2 rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-on-brand">{waiting}</span> : null}
            </Link>
          ) : null}
          {putAway > 0 || archived ? <Link href="/messages?box=archived" className="tab" aria-current={archived ? "page" : undefined}>Archived</Link> : null}
        </nav>
      ) : null}

      {conversations.length ? (
        <ul className="mt-2 divide-y divide-rule border-b border-rule" aria-label={requests ? "Requests" : archived ? "Archived conversations" : "Conversations"}>
          {conversations.map((conversation) => {
            const bold = conversation.unread > 0 && !conversation.muted;
            return (
              <li key={conversation.id}>
                <Link href={`/messages/${conversation.id}`} className="flex items-center gap-3 px-1 py-3 hover:bg-surface">
                  <Avatar person={conversation.other ?? { displayName: conversation.name }} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate ${bold ? "font-bold" : "font-semibold"}`}>
                      {conversation.isGroup ? <span className="mr-1 rounded bg-surface px-1 text-xs font-normal text-ink-soft">Group</span> : null}
                      {conversation.name}
                      {conversation.pinned ? (
                        <svg viewBox="0 0 24 24" className="ml-1.5 inline h-3.5 w-3.5 align-[-1px] text-ink-soft" role="img" aria-label="Pinned" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 17v5M5 17h14l-1.5-4.5V6a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v6.5z" /></svg>
                      ) : null}
                      {conversation.muted ? <span className="ml-2 text-xs font-normal text-ink-soft">Muted</span> : null}
                    </span>
                    {conversation.found ? (
                      <span className="block truncate text-sm text-ink">“{conversation.found}”</span>
                    ) : conversation.last ? (
                      <span className={`block truncate text-sm ${bold ? "text-ink" : "text-ink-soft"}`}>
                        {conversation.last.mine ? "You: " : ""}
                        {conversation.last.text}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1 text-xs text-ink-soft">
                    {conversation.last ? <time dateTime={conversation.last.at}>{timeAgo(new Date(conversation.last.at), now)}</time> : null}
                    {conversation.unread && !requests ? (
                      <span className={`rounded-full px-2 py-0.5 font-bold ${conversation.muted ? "bg-surface text-ink-soft" : "bg-brand text-on-brand"}`} aria-label={`${conversation.unread} new`}>{conversation.unread}</span>
                    ) : null}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="card mt-5 p-6 text-ink-soft">
          {looked ? (
            <>Nothing found for “{looked}”.</>
          ) : requests ? (
            <>No requests.</>
          ) : archived ? (
            <>Nothing archived.</>
          ) : (
            <>
              No conversations yet. Write to someone from their profile, or send them a news story from the <Link href="/news" className="link">News</Link> page.
            </>
          )}
        </div>
      )}
    </div>
  );
}
