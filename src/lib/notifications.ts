// What a person is told about: a reply to their post, a challenge to or evidence on one of their claims, a new analysis
// of their claim, a new follower, a repost of their post, and moderators' decisions that concern them. Notifications are private to the person
// they are for. Nobody is ever told about something they did themselves.
import type { NotificationKind } from "@/generated/prisma/client";
import { db } from "@/lib/db";

export type { NotificationKind };

const DETAIL_MAX = 200;

export async function notify(note: { userId: string | null | undefined; kind: NotificationKind; actorId?: string | null; postId?: string | null; claimId?: string | null; detail?: string | null }): Promise<void> {
  if (!note.userId || note.userId === note.actorId) return;
  const detail = note.detail ? note.detail.replace(/\s+/g, " ").trim().slice(0, DETAIL_MAX) : null;
  await db.notification.create({
    data: { userId: note.userId, kind: note.kind, actorId: note.actorId ?? null, postId: note.postId ?? null, claimId: note.claimId ?? null, detail },
  });
}

export async function unreadNotificationCount(userId: string): Promise<number> {
  return db.notification.count({ where: { userId, readAt: null } });
}

export type ShownNotification = {
  id: string;
  kind: NotificationKind;
  unread: boolean;
  at: Date;
  actor: { username: string | null; displayName: string | null } | null;
  /** Where it leads. */
  href: string;
  /** What happened, in words. */
  text: string;
  detail: string | null;
};

function sentence(kind: NotificationKind, who: string): string {
  switch (kind) {
    case "REPLY":
      return `${who} replied to your post`;
    case "CHALLENGE":
      return `${who} challenged your claim, with counter-evidence`;
    case "EVIDENCE_FOR":
      return `${who} attached evidence for your claim`;
    case "EVIDENCE_AGAINST":
      return `${who} attached evidence against your claim`;
    case "ANALYSIS":
      return "The analysis of your claim is ready";
    case "FOLLOW":
      return `${who} followed you`;
    case "REPOST":
      return `${who} reposted your post`;
    case "POST_REMOVED":
      return "A moderator took down your post";
    case "FLAG_DECIDED":
      return "A moderator decided on a flag you raised";
  }
}

/** A person's notifications, the newest first. */
export async function notificationsFor(userId: string, limit = 100): Promise<ShownNotification[]> {
  const rows = await db.notification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      kind: true,
      readAt: true,
      createdAt: true,
      claimId: true,
      detail: true,
      actor: { select: { username: true, displayName: true } },
      post: { select: { id: true, rootId: true } },
    },
  });
  return rows.map((row) => {
    const who = row.actor ? row.actor.displayName || (row.actor.username ? `@${row.actor.username}` : "Someone") : "Someone";
    const thread = row.post ? row.post.rootId ?? row.post.id : null;
    let href = "/";
    if (row.kind === "FOLLOW" && row.actor?.username) href = `/u/${row.actor.username}`;
    else if (row.kind === "FLAG_DECIDED") href = "/flags";
    else if (thread && row.post) href = `/post/${thread}${row.claimId ? `#claim-${row.claimId}` : row.post.rootId ? `#post-${row.post.id}` : ""}`;
    return { id: row.id, kind: row.kind, unread: !row.readAt, at: row.createdAt, actor: row.actor, href, text: sentence(row.kind, who), detail: row.detail };
  });
}

export async function markAllRead(userId: string): Promise<void> {
  await db.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
}
