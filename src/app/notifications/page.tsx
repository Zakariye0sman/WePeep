// Notifications: what has happened that concerns you. Private to you. Opening this page marks them as seen (on the
// Mentions list, those it shows). Likes on one post, reposts of one post and new followers close together in time are
// one line, with the faces of the people (lib/notifications/index.ts).
import type { Metadata } from "next";
import Link from "next/link";

import { Avatar } from "@/components/people/avatar";
import { WatchedList } from "@/components/posts/watched";
import { fullDate, timeAgo } from "@/lib/site/format";
import { markAllRead, notificationsFor, type NotificationsShown, type ShownNotification } from "@/lib/notifications";
import { requireViewer } from "@/lib/accounts/session";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

const LISTS: { key: NotificationsShown; label: string; href: string }[] = [
  { key: "all", label: "All", href: "/notifications" },
  { key: "mentions", label: "Mentions", href: "/notifications?show=mentions" },
];

/** The faces of who did it (two, overlapping, for several); for what nobody did (a sign-in, a decision), a bell. */
function Faces({ note }: { note: ShownNotification }) {
  if (note.actors.length === 0) {
    return (
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface text-ink-soft" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0" />
        </svg>
      </span>
    );
  }
  if (note.actors.length === 1) return <Avatar person={note.actors[0]} size={40} />;
  return (
    <span className="relative h-10 w-10 shrink-0" aria-hidden="true">
      {note.actors.slice(0, 2).map((person, at) => (
        <Avatar key={at} person={person} size={28} className={`absolute ring-2 ring-paper ${at === 0 ? "right-0 top-0" : "bottom-0 left-0"}`} />
      ))}
    </span>
  );
}

export default async function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  const viewer = await requireViewer("/notifications");
  const show: NotificationsShown = (await searchParams).show === "mentions" ? "mentions" : "all";
  const notifications = await notificationsFor(viewer.id, { show, me: viewer.username ?? null });
  await markAllRead(viewer.id, show);
  const now = new Date();

  return (
    <div className="max-w-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="headline text-3xl">Notifications</h1>
        <Link href="/settings#settings-notifications" className="button button-small">Choose what you are told</Link>
      </div>
      <nav aria-label="Which notifications" className="-mx-4 mt-4 flex border-b border-rule px-4">
        {LISTS.map((list) => (
          <Link key={list.key} href={list.href} className="tab" aria-current={list.key === show ? "page" : undefined}>
            {list.label}
          </Link>
        ))}
      </nav>
      {/* (posts watched on this phone that changed since: kept on the phone, components/posts/watched.tsx) */}
      <WatchedList />
      {notifications.length ? (
        <ol className="divide-y divide-rule border-b border-rule">
          {notifications.map((note) => (
            <li key={note.id}>
              <Link href={note.href} className={`flex items-start gap-3 px-1 py-3 hover:bg-surface ${note.unread ? "" : "text-ink-soft"}`}>
                <Faces note={note} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-3">
                    <span className={note.unread ? "font-semibold text-ink" : ""}>
                      {note.unread ? <span className="mr-2 inline-block h-2 w-2 rounded-full bg-brand align-middle" aria-label="New" /> : null}
                      {note.text}
                    </span>
                    <time dateTime={note.at.toISOString()} title={fullDate(note.at)} className="shrink-0 text-xs text-ink-soft">{timeAgo(note.at, now)}</time>
                  </span>
                  {note.detail ? <span className="mt-1 block truncate text-sm text-ink-soft">“{note.detail}”</span> : null}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <div className="card mt-5 p-6 text-ink-soft">{show === "mentions" ? "No one has mentioned you or replied to you yet." : "Nothing yet."}</div>
      )}
    </div>
  );
}
