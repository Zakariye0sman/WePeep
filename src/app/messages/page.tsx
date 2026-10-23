// Messages: a person's private conversations, looked through for a word, the requests waiting for them (messages from
// people they do not follow, which they accept, decline or block), and what they archived. Their conversations
// themselves are in the Inbox (app/inbox/page.tsx, since 22 October 2026): this address with nothing asked goes there.
// Only the people in a conversation can read it. Nothing here is public, ranked, or read by the fact-check.
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ConversationList } from "@/components/messages/conversation-list";
import { INBOX } from "@/lib/site/app";
import { SEARCH_MESSAGES_MAX, conversationsFor } from "@/lib/messages";
import { requireViewer } from "@/lib/accounts/session";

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
  const conversations = await conversationsFor(viewer.id, { box: requests ? "requests" : archived ? "archived" : "inbox", query: looked });
  const now = new Date();

  return (
    <div className="max-w-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="headline text-3xl">{requests ? "Message requests" : archived ? "Archived" : "Messages"}</h1>
      </div>

      <form action="/messages" role="search" className="mt-4 flex gap-2">
        {requests || archived ? <input type="hidden" name="box" value={requests ? "requests" : "archived"} /> : null}
        <label htmlFor="find-conversation" className="sr-only">Search your messages</label>
        <input id="find-conversation" name="q" type="search" defaultValue={looked} maxLength={SEARCH_MESSAGES_MAX} placeholder="Search your messages" className="field min-w-0 flex-1" />
        <button type="submit" className="button">Search</button>
      </form>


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
