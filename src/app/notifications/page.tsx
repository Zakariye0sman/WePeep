// Notifications: what has happened that concerns you. Private to you. Opening this page marks them as seen.
import type { Metadata } from "next";
import Link from "next/link";

import { fullDate, timeAgo } from "@/lib/format";
import { markAllRead, notificationsFor } from "@/lib/notifications";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const viewer = await requireViewer("/notifications");
  const notifications = await notificationsFor(viewer.id);
  await markAllRead(viewer.id);
  const now = new Date();

  return (
    <div className="max-w-2xl">
      <h1 className="headline text-3xl">Notifications</h1>
      <p className="hint mt-1">Replies to your posts, challenges and evidence on your claims, new analyses of them, new followers, and moderators&apos; decisions that concern you.</p>
      {notifications.length ? (
        <ol className="mt-5 divide-y divide-rule border-y border-rule">
          {notifications.map((note) => (
            <li key={note.id}>
              <Link href={note.href} className={`block px-1 py-3 hover:bg-surface ${note.unread ? "" : "text-ink-soft"}`}>
                <span className="flex items-start justify-between gap-3">
                  <span className={note.unread ? "font-semibold text-ink" : ""}>
                    {note.unread ? <span className="mr-2 inline-block h-2 w-2 rounded-full bg-brand align-middle" aria-label="New" /> : null}
                    {note.text}
                  </span>
                  <time dateTime={note.at.toISOString()} title={fullDate(note.at)} className="shrink-0 text-xs text-ink-soft">{timeAgo(note.at, now)}</time>
                </span>
                {note.detail ? <span className="mt-1 block truncate text-sm text-ink-soft">“{note.detail}”</span> : null}
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <div className="card mt-5 p-6 text-ink-soft">Nothing yet. When someone replies to you, adds evidence to your claims or challenges them, you will see it here.</div>
      )}
    </div>
  );
}
