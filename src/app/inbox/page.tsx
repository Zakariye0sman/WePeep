// The Inbox (the owner, 22 October 2026): a person's messages and notifications under one tab. Along the top, a bar of
// its own: a new group chat at the left, "Inbox" in the middle with how their activity status looks to others
// (components/messages/activity-status.tsx), and search at the right. Under it, the notes of the people they follow
// (components/social/notes-strip.tsx). Then what has happened that
// concerns them (notifications, message requests), and their conversations, the most recent first, with a green dot on
// whoever is here now.
//
// One page since 6 November 2026 (the owner: Inbox, Notifications and Messages were three): ?view=notifications (with
// &list=mentions) shows the notifications (components/notifications/notification-list.tsx), ?view=requests the messages
// from people they do not follow, which they accept, decline or block, ?view=archived what they archived, and ?q= the
// conversations a word is in. /notifications and /messages come here (next.config.ts). Only the people in a
// conversation can read it; nothing here is public, ranked, or read by the fact-check.
import type { Metadata } from "next";
import Link from "next/link";

import { ActivityStatus } from "@/components/messages/activity-status";
import { NotificationList } from "@/components/notifications/notification-list";
import { SearchIcon } from "@/components/search/search-field";
import { EmptyState } from "@/components/shell/empty-state";
import { ConversationList } from "@/components/messages/conversation-list";
import { db } from "@/lib/db";
import { SEARCH_MESSAGES_MAX, activeNow, archivedCount, conversationsFor, requestCount } from "@/lib/messages";
import { notificationsFor, unreadNotificationCount } from "@/lib/notifications";
import { requireViewer } from "@/lib/accounts/session";
import { notesFor } from "@/lib/social/notes";
import { NotesStrip } from "@/components/social/notes-strip";
import { serverT } from "@/lib/site/i18n-server";

export const metadata: Metadata = { title: "Inbox" };
export const dynamic = "force-dynamic";

const ICON = "flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-surface";
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** A line at the top of the Inbox: what it is, the newest of it, and how many are new. */
function Row({ href, title, detail, count, children }: { href: string; title: string; detail?: string; count: number; children: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="flex items-center gap-3 px-1 py-3 hover:bg-surface">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-surface text-ink" aria-hidden="true">{children}</span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${count ? "font-bold" : "font-semibold"}`}>{title}</span>
          {detail ? <span className={`block truncate text-sm ${count ? "text-ink" : "text-ink-soft"}`}>{detail}</span> : null}
        </span>
        {count ? <span className="min-w-5 shrink-0 rounded-full bg-[var(--breaking)] px-1.5 text-center text-xs font-bold leading-5 text-paper" aria-label={`${count} new`}>{count > 99 ? "99+" : count}</span> : null}
      </Link>
    </li>
  );
}

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/**
 * A view of the Inbox other than its conversations, as a screen of its own in the apps people know: a bar with the way
 * back to the Inbox, what it is, and at its end what belongs there (the app's bar is put away for it, as for the Inbox's
 * own: globals.css, [data-own-bar]).
 */
async function Back({ title, end = null, children }: { title: string; end?: React.ReactNode; children: React.ReactNode }) {
  const t = await serverT();
  return (
    <div className="mx-auto max-w-2xl">
      <div data-own-bar className="sticky top-0 z-40 -mx-4 -mt-5 grid grid-cols-[3rem_1fr_3rem] items-center border-b border-rule bg-paper/95 px-2 py-1.5 backdrop-blur">
        <Link href="/inbox" transitionTypes={["nav-back"]} className={ICON} aria-label={t("Back to the Inbox")} title={t("Inbox")}>
          <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" {...stroke}>
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        <h1 className="truncate text-center text-lg font-semibold">{title}</h1>
        <span className="justify-self-end">{end}</span>
      </div>
      {children}
    </div>
  );
}

export default async function InboxPage({ searchParams }: PageProps<"/inbox">) {
  const query = await searchParams;
  const viewer = await requireViewer("/inbox");
  const t = await serverT();
  const view = one(query.view);
  if (view === "notifications") {
    return (
      <Back
        title={t("Notifications")}
        end={
          <Link href="/settings#settings-notifications" className={ICON} aria-label={t("Choose what you are told")} title={t("Choose what you are told")}>
            <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" {...stroke}>
              <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4" />
            </svg>
          </Link>
        }
      >
        <NotificationList viewerId={viewer.id} me={viewer.username ?? null} show={one(query.list) === "mentions" ? "mentions" : "all"} />
      </Back>
    );
  }
  const looked = one(query.q).replace(/\s+/g, " ").trim().slice(0, SEARCH_MESSAGES_MAX);
  if (view === "requests" || view === "archived" || looked) {
    const requests = view === "requests";
    const archived = view === "archived";
    const found = await conversationsFor(viewer.id, { box: requests ? "requests" : archived ? "archived" : "inbox", query: looked });
    const title = t(requests ? "Message requests" : archived ? "Archived" : "Messages");
    return (
      <Back title={title}>
        <form action="/inbox" role="search" className="mt-3 flex gap-2">
          {requests || archived ? <input type="hidden" name="view" value={view} /> : null}
          <label htmlFor="find-conversation" className="sr-only">{t("Search your messages")}</label>
          <span className="relative min-w-0 flex-1">
            <SearchIcon />
            <input id="find-conversation" name="q" type="search" defaultValue={looked} maxLength={SEARCH_MESSAGES_MAX} placeholder={t("Search your messages")} className="field field-search" />
          </span>
          <button type="submit" className="button">{t("Search")}</button>
        </form>
        {found.length ? (
          <div className="mt-2">
            <ConversationList conversations={found} now={new Date()} requests={requests} label={t(requests ? "Requests" : archived ? "Archived conversations" : "Conversations")} />
          </div>
        ) : (
          <div className="card mt-5 p-6 text-ink-soft">
            {looked ? t("Nothing found for “{query}”.", { query: looked }) : t(requests ? "No requests." : "Nothing archived.")}
          </div>
        )}
      </Back>
    );
  }
  const [me, conversations, notices, latest, waiting, putAway] = await Promise.all([
    db.user.findUnique({ where: { id: viewer.id }, select: { showActive: true } }),
    conversationsFor(viewer.id),
    unreadNotificationCount(viewer.id),
    notificationsFor(viewer.id, { me: viewer.username ?? null, limit: 1, t }),
    requestCount(viewer.id),
    archivedCount(viewer.id),
  ]);
  // (notes above the Inbox: lib/social/notes.ts)
  const notes = await notesFor(viewer.id);
  const active = await activeNow(viewer.id, conversations.flatMap((conversation) => (conversation.other ? [conversation.other.id] : [])));
  const now = new Date();

  return (
    <div className="mx-auto max-w-2xl">
      {/* (the Inbox's own bar: the app's is put away while it is here, globals.css) */}
      <div data-own-bar className="sticky top-0 z-40 -mx-4 -mt-5 grid grid-cols-[3rem_1fr_3rem] items-center border-b border-rule bg-paper/95 px-2 py-1.5 backdrop-blur">
        <Link href="/messages/new?group=1" className={ICON} aria-label={t("New group chat")} title={t("New group chat")}>
          <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" {...stroke}>
            <circle cx="9" cy="8" r="3.2" />
            <path d="M3 19a6 6 0 0 1 12 0" />
            <path d="M19 8v6M16 11h6" />
          </svg>
        </Link>
        <div className="flex min-w-0 items-center justify-center gap-2">
          <h1 className="text-lg font-semibold">{t("Inbox")}</h1>
          <ActivityStatus on={me?.showActive !== false} />
        </div>
        {/* (the search here is of one's messages, under the notes: the whole of WePeop is searched from Home. Since 7
            November 2026, the owner: two searches on one screen) */}
        <Link href="/messages/new" className={`${ICON} justify-self-end`} aria-label={t("New message")} title={t("New message")}>
          <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" {...stroke}>
            <path d="M12 4H6.5A2.5 2.5 0 0 0 4 6.5v11A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5V12" />
            <path d="M17.6 3.6a2 2 0 0 1 2.8 2.8L12 14.8l-3.6.8.8-3.6z" />
          </svg>
        </Link>
      </div>

      <NotesStrip mine={notes.mine} others={notes.others} />

      <ul className="mt-2 divide-y divide-rule border-y border-rule" aria-label="Activity">
        <Row href="/inbox?view=notifications" title={t("Notifications")} detail={latest[0]?.text ?? t("Nothing yet")} count={notices}>
          <svg viewBox="0 0 24 24" className="h-6 w-6" {...stroke}>
            <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
            <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
          </svg>
        </Row>
        {waiting ? (
          <Row href="/inbox?view=requests" title={t("Message requests")} count={waiting}>
            <svg viewBox="0 0 24 24" className="h-6 w-6" {...stroke}>
              <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
              <path d="M12 8v4M12 15.5v.5" />
            </svg>
          </Row>
        ) : null}
      </ul>

      <div className="mt-5 flex items-baseline justify-between gap-3 px-1">
        <h2 className="font-semibold">{t("Messages")}</h2>
        <span className="flex gap-4 text-sm">
          {putAway ? <Link href="/inbox?view=archived" className="link">{t("Archived")}</Link> : null}
        </span>
      </div>
      {conversations.length ? (
        <>
          <form action="/inbox" role="search" className="relative mt-2">
            <label htmlFor="find-conversation" className="sr-only">{t("Search your messages")}</label>
            <SearchIcon />
            <input id="find-conversation" name="q" type="search" maxLength={SEARCH_MESSAGES_MAX} placeholder={t("Search your messages")} className="field field-search" />
          </form>
          <div className="mt-1">
            <ConversationList conversations={conversations} now={now} active={active} label="Conversations" />
          </div>
        </>
      ) : (
        <EmptyState icon="chat" action={{ href: "/messages/new", label: t("New message"), acts: true }}>{t("No conversations yet.")}</EmptyState>
      )}
    </div>
  );
}
