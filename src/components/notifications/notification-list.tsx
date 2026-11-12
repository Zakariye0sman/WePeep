// Notifications: what has happened that concerns someone, as the Inbox shows it (app/inbox/page.tsx, ?view=notifications;
// a page of its own until 6 November 2026). Private to them. Shown, they are marked as seen (on the Mentions list, those
// it shows). Likes on one post, reposts of one post and new followers close together in time are one line, with the
// faces of the people (lib/notifications/index.ts).
import Link from "next/link";

import { Avatar } from "@/components/people/avatar";
import { Peeper } from "@/components/peeper/peeper";
import { EmptyState } from "@/components/shell/empty-state";
import { WatchedList } from "@/components/posts/watched";
import { fullDate, timeAgo } from "@/lib/site/format";
import { markAllRead, notificationsFor, type NotificationsShown, type ShownNotification } from "@/lib/notifications";
import { currentLang, serverT } from "@/lib/site/i18n-server";

const LISTS: { key: NotificationsShown; label: string; href: string }[] = [
  { key: "all", label: "All", href: "/inbox?view=notifications" },
  { key: "mentions", label: "Mentions", href: "/inbox?view=notifications&list=mentions" },
];

const DAY = 86_400_000;

/**
 * The list in parts, as Instagram has it: what is new since they last looked, then by how long ago (by days gone, not by
 * the calendar: the server does not know the reader's time of day). In the order the list has them, newest first.
 */
function partsOf(notes: ShownNotification[], now: Date): { key: string; name: string; notes: ShownNotification[] }[] {
  const parts = new Map<string, { key: string; name: string; notes: ShownNotification[] }>();
  for (const note of notes) {
    const ago = now.getTime() - note.at.getTime();
    const [key, name] = note.unread ? ["new", "New"] : ago < 7 * DAY ? ["week", "This week"] : ago < 30 * DAY ? ["month", "This month"] : ["earlier", "Earlier"];
    const part = parts.get(key) ?? { key, name, notes: [] };
    part.notes.push(note);
    parts.set(key, part);
  }
  return [...parts.values()];
}

/** The faces of who did it (two, overlapping, for several); for what nobody did (a sign-in, a decision), a bell. */
function Faces({ note }: { note: ShownNotification }) {
  // (a celebration: Peeper, happy, lib/posts/milestones.ts)
  if (note.kind === "MILESTONE" || note.kind === "FIRST_REPORT") return <span className="grid h-10 w-10 shrink-0 place-items-center" aria-hidden="true"><Peeper mood="happy" size={40} /></span>;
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

export async function NotificationList({ viewerId, me, show }: { viewerId: string; me: string | null; show: NotificationsShown }) {
  const t = await serverT();
  const notifications = await notificationsFor(viewerId, { show, me, t });
  await markAllRead(viewerId, show);
  const now = new Date();
  const lang = await currentLang();
  return (
    <>
      <nav aria-label="Which notifications" className="-mx-4 flex border-b border-rule px-4">
        {LISTS.map((list) => (
          <Link key={list.key} href={list.href} className="tab" aria-current={list.key === show ? "page" : undefined}>
            {t(list.label)}
          </Link>
        ))}
      </nav>
      {/* (posts watched on this phone that changed since: kept on the phone, components/posts/watched.tsx) */}
      <WatchedList />
      {notifications.length ? (
        partsOf(notifications, now).map((part) => (
          <section key={part.key} aria-labelledby={`notifications-${part.key}`} data-notifications-part={part.key}>
            <h3 id={`notifications-${part.key}`} className="section-title px-1 pb-1 pt-6">{t(part.name)}</h3>
            <ol className="divide-y divide-rule">
              {part.notes.map((note) => (
                <li key={note.id}>
                  <Link href={note.href} className={`flex items-start gap-3 px-1 py-3 hover:bg-surface ${note.unread ? "" : "text-ink-soft"}`}>
                    <Faces note={note} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-3">
                        <span className={note.unread ? "font-semibold text-ink" : ""}>
                          {note.unread ? <span className="mr-2 inline-block h-2 w-2 rounded-full bg-brand align-middle" aria-label={t("New")} /> : null}
                          {note.text}
                        </span>
                        <time dateTime={note.at.toISOString()} title={fullDate(note.at)} className="shrink-0 text-xs text-ink-soft">{timeAgo(note.at, now, lang)}</time>
                      </span>
                      {note.detail ? <span className="mt-1 block truncate text-sm text-ink-soft">“{note.detail}”</span> : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        ))
      ) : (
        <EmptyState icon="bell" peeper="curious">{t(show === "mentions" ? "No one has mentioned you or replied to you yet." : "No notifications yet. You are told here when someone follows you or answers your posts.")}</EmptyState>
      )}
    </>
  );
}
