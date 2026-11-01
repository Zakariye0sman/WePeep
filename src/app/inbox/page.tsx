// The Inbox (the owner, 22 October 2026): a person's messages and notifications under one tab. Along the top, a bar of
// its own: a new group chat at the left, "Inbox" in the middle with how their activity status looks to others
// (components/messages/activity-status.tsx), and search at the right. Under it, the stories (components/stories/stories-row.tsx: their
// own picture under a thought cloud, and the people they follow who have stories up). Then what has happened that
// concerns them (notifications, message requests), and their conversations, the most recent first, with a green dot on
// whoever is here now.
import type { Metadata } from "next";
import Link from "next/link";

import { ActivityStatus } from "@/components/messages/activity-status";
import { ConversationList } from "@/components/messages/conversation-list";
import { StoriesRow } from "@/components/stories/stories-row";
import { db } from "@/lib/db";
import { SEARCH_MESSAGES_MAX, activeNow, archivedCount, conversationsFor, requestCount } from "@/lib/messages";
import { notificationsFor, unreadNotificationCount } from "@/lib/notifications";
import { requireViewer } from "@/lib/accounts/session";
import { storyRow } from "@/lib/stories";
import { notesFor } from "@/lib/social/notes";
import { channelsJoined } from "@/lib/social/channels";
import { NotesStrip } from "@/components/social/notes-strip";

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

export default async function InboxPage() {
  const viewer = await requireViewer("/inbox");
  const [me, conversations, notices, latest, waiting, putAway, stories] = await Promise.all([
    db.user.findUnique({ where: { id: viewer.id }, select: { showActive: true } }),
    conversationsFor(viewer.id),
    unreadNotificationCount(viewer.id),
    notificationsFor(viewer.id, { me: viewer.username ?? null, limit: 1 }),
    requestCount(viewer.id),
    archivedCount(viewer.id),
    storyRow(viewer.id),
  ]);
  // (notes above the Inbox: lib/social/notes.ts)
  const notes = await notesFor(viewer.id);
  // (the broadcast channels they joined: lib/social/channels.ts)
  const channels = await channelsJoined(viewer.id);
  const active = await activeNow(viewer.id, conversations.flatMap((conversation) => (conversation.other ? [conversation.other.id] : [])));
  const now = new Date();

  return (
    <div className="mx-auto max-w-2xl">
      {/* (the Inbox's own bar: the app's is put away while it is here, globals.css) */}
      <div data-own-bar className="sticky top-0 z-40 -mx-4 -mt-5 grid grid-cols-[3rem_1fr_3rem] items-center border-b border-rule bg-paper/95 px-2 py-1.5 backdrop-blur">
        <Link href="/messages/new?group=1" className={ICON} aria-label="New group chat" title="New group chat">
          <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" {...stroke}>
            <circle cx="9" cy="8" r="3.2" />
            <path d="M3 19a6 6 0 0 1 12 0" />
            <path d="M19 8v6M16 11h6" />
          </svg>
        </Link>
        <div className="flex min-w-0 items-center justify-center gap-2">
          <h1 className="text-lg font-semibold">Inbox</h1>
          <ActivityStatus on={me?.showActive !== false} />
        </div>
        <Link href="/search" className={`${ICON} justify-self-end`} aria-label="Search" title="Search">
          <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" {...stroke}>
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
        </Link>
      </div>

      <StoriesRow me={{ username: viewer.username ?? null, displayName: viewer.displayName ?? null, avatarId: viewer.avatarId ?? null }} mine={stories.mine} people={stories.people} now={now} />
      <NotesStrip mine={notes.mine} others={notes.others} />
      {channels.length ? (
        <section aria-label="Channels" className="mt-2" data-channels>
          <h2 className="kicker px-1">Channels</h2>
          <ul className="mt-1 divide-y divide-rule border-y border-rule">
            {channels.map((one) => (
              <li key={one.id}>
                <Link href={`/u/${one.owner.username}/channel`} className="flex items-center gap-3 px-1 py-2 hover:bg-surface">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{one.name}{one.muted ? " (muted)" : ""}</span>
                    {one.latest ? <span className="block truncate text-sm text-ink-soft">{one.latest.body}</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <ul className="mt-2 divide-y divide-rule border-y border-rule" aria-label="Activity">
        <Row href="/notifications" title="Notifications" detail={latest[0]?.text ?? "Nothing yet"} count={notices}>
          <svg viewBox="0 0 24 24" className="h-6 w-6" {...stroke}>
            <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
            <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
          </svg>
        </Row>
        {waiting ? (
          <Row href="/messages?box=requests" title="Message requests" count={waiting}>
            <svg viewBox="0 0 24 24" className="h-6 w-6" {...stroke}>
              <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
              <path d="M12 8v4M12 15.5v.5" />
            </svg>
          </Row>
        ) : null}
      </ul>

      <div className="mt-5 flex items-baseline justify-between gap-3 px-1">
        <h2 className="font-semibold">Messages</h2>
        <span className="flex gap-4 text-sm">
          {putAway ? <Link href="/messages?box=archived" className="link">Archived</Link> : null}
          <Link href="/messages/new" className="link">New message</Link>
        </span>
      </div>
      {conversations.length ? (
        <>
          <form action="/messages" role="search" className="mt-2">
            <label htmlFor="find-conversation" className="sr-only">Search your messages</label>
            <input id="find-conversation" name="q" type="search" maxLength={SEARCH_MESSAGES_MAX} placeholder="Search your messages" className="field" />
          </form>
          <div className="mt-1">
            <ConversationList conversations={conversations} now={now} active={active} label="Conversations" />
          </div>
        </>
      ) : (
        <p className="mt-2 px-1 py-6 text-center text-ink-soft">No conversations yet.</p>
      )}
    </div>
  );
}
