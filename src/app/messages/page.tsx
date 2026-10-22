// Messages: a person's private conversations, looked through for a word, the requests waiting for them (messages from
// people they do not follow, which they accept, decline or block), and what they archived. Their conversations
// themselves are in the Inbox (app/inbox/page.tsx, since 22 October 2026): this address with nothing asked goes there.
// Only the people in a conversation can read it. Nothing here is public, ranked, or read by the fact-check.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ConversationList } from "@/components/conversation-list";
import { INBOX } from "@/lib/app";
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
  if (!requests && !archived && !looked) redirect(INBOX);
  const [conversations, waiting, putAway] = await Promise.all([conversationsFor(viewer.id, { box: requests ? "requests" : archived ? "archived" : "inbox", query: looked }), requestCount(viewer.id), archivedCount(viewer.id)]);
  const now = new Date();

  return (
    <div className="max-w-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="headline text-3xl">{requests ? "Message requests" : archived ? "Archived" : "Messages"}</h1>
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
          <Link href={looked ? `/messages?q=${encodeURIComponent(looked)}` : INBOX} className="tab" aria-current={requests || archived ? undefined : "page"}>Inbox</Link>
          {waiting > 0 || requests ? (
            <Link href="/messages?box=requests" className="tab" aria-current={requests ? "page" : undefined}>
              Requests{waiting ? <span className="ml-2 rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-on-brand">{waiting}</span> : null}
            </Link>
          ) : null}
          {putAway > 0 || archived ? <Link href="/messages?box=archived" className="tab" aria-current={archived ? "page" : undefined}>Archived</Link> : null}
        </nav>
      ) : null}

      {conversations.length ? (
        <div className="mt-2">
          <ConversationList conversations={conversations} now={now} requests={requests} label={requests ? "Requests" : archived ? "Archived conversations" : "Conversations"} />
        </div>
      ) : (
        <div className="card mt-5 p-6 text-ink-soft">
          {looked ? (
            <>Nothing found for “{looked}”.</>
          ) : requests ? (
            <>No requests.</>
          ) : archived ? (
            <>Nothing archived.</>
          ) : (
            <>No conversations yet. Write to someone from their profile.</>
          )}
        </div>
      )}
    </div>
  );
}
