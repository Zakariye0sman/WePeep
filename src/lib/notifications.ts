// What a person is told about: a reply to their post, a like or a repost of it, a mention of them, a challenge to or
// evidence on one of their claims, a new analysis of their claim, a new follower, a sign-in to their account or a
// change to it, and moderators' decisions that concern them. Notifications are private to the person they are for.
// Nobody is ever told about something they did themselves.
//
// A person chooses which kinds they are told about (Settings, "Notifications"). Five kinds cannot be switched off,
// because they are about the account itself or about what was done to the person's own posts: a sign-in, a change to
// the account, a post of theirs taken down or put back up, and the decision on a flag they raised.
import type { NotificationKind } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs/queue";
import { PUSH_NOTIFICATION_JOB, pushReady } from "@/lib/push-jobs";
import { tell } from "@/lib/live";

export type { NotificationKind };

const DETAIL_MAX = 200;

/** The kinds a person may switch off, as the choices Settings offers. (One choice may cover several kinds.) */
export const NOTIFICATION_CHOICES = [
  { key: "FOLLOW", label: "New followers", kinds: ["FOLLOW"] },
  { key: "LIKE", label: "Likes on your posts", kinds: ["LIKE"] },
  { key: "REPLY", label: "Replies to your posts", kinds: ["REPLY"] },
  { key: "MENTION", label: "Mentions of you", kinds: ["MENTION"] },
  { key: "REPOST", label: "Reposts of your posts", kinds: ["REPOST"] },
  { key: "EVIDENCE", label: "Evidence and challenges on your claims", kinds: ["CHALLENGE", "EVIDENCE_FOR", "EVIDENCE_AGAINST"] },
  { key: "ANALYSIS", label: "Analyses of your claims", kinds: ["ANALYSIS"] },
] as const satisfies readonly { key: string; label: string; kinds: readonly NotificationKind[] }[];

export type NotificationChoice = (typeof NOTIFICATION_CHOICES)[number]["key"];
const CHOICE_KEYS = NOTIFICATION_CHOICES.map((choice) => choice.key) as readonly string[];

/** Always told, whatever the person has switched off. */
export const ALWAYS_TOLD: readonly NotificationKind[] = ["SIGN_IN", "ACCOUNT", "POST_REMOVED", "POST_RESTORED", "FLAG_DECIDED"];

/** The choices a person has switched off, from how they are stored (names separated by commas). */
export function mutedChoices(stored: string | null | undefined): NotificationChoice[] {
  return (stored ?? "").split(",").filter((key): key is NotificationChoice => CHOICE_KEYS.includes(key));
}

/** Whether a kind of notification is switched off by these choices. (Those that are always told never are.) */
export function isMuted(kind: NotificationKind, stored: string | null | undefined): boolean {
  if (ALWAYS_TOLD.includes(kind)) return false;
  const muted = mutedChoices(stored);
  return NOTIFICATION_CHOICES.some((choice) => muted.includes(choice.key) && (choice.kinds as readonly NotificationKind[]).includes(kind));
}

/** Saves which kinds a person wants switched off (anything that is not one of the choices is ignored). */
export async function setMutedNotifications(userId: string, keys: readonly string[]): Promise<void> {
  const muted = CHOICE_KEYS.filter((key) => keys.includes(key));
  await db.user.update({ where: { id: userId }, data: { mutedNotifications: muted.join(",") } });
}

/** Tells someone something. Returns whether they were told (not: it was their own doing, or they switched it off). */
export async function notify(note: { userId: string | null | undefined; kind: NotificationKind; actorId?: string | null; postId?: string | null; claimId?: string | null; detail?: string | null }): Promise<boolean> {
  if (!note.userId || note.userId === note.actorId) return false;
  // (what someone a person has blocked, or muted, does is not put in front of them)
  if (note.actorId && (await db.block.count({ where: { blockerId: note.userId, blockedId: note.actorId } })) > 0) return false;
  if (note.actorId && (await db.mute.count({ where: { muterId: note.userId, mutedId: note.actorId } })) > 0) return false;
  if (!ALWAYS_TOLD.includes(note.kind)) {
    const person = await db.user.findUnique({ where: { id: note.userId }, select: { mutedNotifications: true } });
    if (!person || isMuted(note.kind, person.mutedNotifications)) return false;
  }
  const detail = note.detail ? note.detail.replace(/\s+/g, " ").trim().slice(0, DETAIL_MAX) : null;
  const made = await db.notification.create({
    data: { userId: note.userId, kind: note.kind, actorId: note.actorId ?? null, postId: note.postId ?? null, claimId: note.claimId ?? null, detail },
    select: { id: true },
  });
  tell(note.userId, { what: "notification" });   // (a page they have open shows it at once)
  // ...and their phones, where they turned that on (lib/push.ts), sent in the background
  if (pushReady() && (await db.pushSubscription.count({ where: { userId: note.userId } })) > 0) {
    await enqueue(PUSH_NOTIFICATION_JOB, { notificationId: made.id }).catch((error: unknown) => console.error("a phone notification could not be queued", error));
  }
  return true;
}

// ---------------------------------------------------------------- mentions

/** The most people one post can mention (and so have told). */
export const MENTIONS_MAX = 10;

/** The usernames mentioned in a text ("@name"), each once, in the order they come. An email address is not a mention. */
export function mentionsIn(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/(^|[^A-Za-z0-9_@./-])@([A-Za-z0-9_]{3,30})(?![A-Za-z0-9_])/g)) {
    const name = match[2].toLowerCase();
    if (!found.includes(name)) found.push(name);
    if (found.length === MENTIONS_MAX) break;
  }
  return found;
}

/**
 * Tells the people mentioned in a post that they were. Not the author; not anyone already told about this post for
 * another reason (`alreadyTold`); not someone who blocked the author or whom the author blocked; and only as each
 * person allows (Settings: anyone, only people they follow, or nobody).
 */
export async function notifyMentions(authorId: string, postId: string, text: string, alreadyTold: readonly (string | null | undefined)[] = []): Promise<number> {
  const names = mentionsIn(text);
  if (names.length === 0) return 0;
  const people = await db.user.findMany({ where: { username: { in: names }, id: { notIn: [authorId, ...alreadyTold.filter((id): id is string => Boolean(id))] } }, select: { id: true, mentionsFrom: true } });
  let told = 0;
  for (const person of people) {
    if (person.mentionsFrom === "NOBODY") continue;
    if ((await db.block.count({ where: { OR: [{ blockerId: person.id, blockedId: authorId }, { blockerId: authorId, blockedId: person.id }] } })) > 0) continue;
    if (person.mentionsFrom === "FOLLOWING" && !(await db.follow.findFirst({ where: { followerId: person.id, userId: authorId }, select: { id: true } }))) continue;
    if (await notify({ userId: person.id, kind: "MENTION", actorId: authorId, postId, detail: text })) told += 1;
  }
  return told;
}

// ---------------------------------------------------------------- reading them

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

/** What happened, in words: the same on the Notifications screen and on a phone (lib/push.ts). */
export function notificationSentence(kind: NotificationKind, who: string, detail: string | null): string {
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
    case "LIKE":
      return `${who} liked your post`;
    case "MENTION":
      return `${who} mentioned you`;
    case "SIGN_IN":
      return "Your account was signed in to. If that was not you, sign out everywhere in Settings.";
    case "ACCOUNT":
      return detail ?? "Something about your account changed";
    case "POST_REMOVED":
      return "A moderator took down your post";
    case "POST_RESTORED":
      return "A moderator put your post back up";
    case "FLAG_DECIDED":
      return "A moderator decided on a flag you raised";
  }
}

/** Where a notification leads: the same from the Notifications screen and from a phone (lib/push.ts). */
export function notificationHref(row: { kind: NotificationKind; claimId: string | null; actor: { username: string | null } | null; post: { id: string; rootId: string | null } | null }): string {
  const thread = row.post ? row.post.rootId ?? row.post.id : null;
  if (row.kind === "SIGN_IN" || row.kind === "ACCOUNT") return "/settings#settings-account";
  if (row.kind === "FOLLOW" && row.actor?.username) return `/u/${row.actor.username}`;
  if (row.kind === "FLAG_DECIDED") return "/flags";
  if (thread && row.post) return `/post/${thread}${row.claimId ? `#claim-${row.claimId}` : row.post.rootId ? `#post-${row.post.id}` : ""}`;
  return "/";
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
    // (what an account notice says IS its detail: it is not repeated under it)
    return { id: row.id, kind: row.kind, unread: !row.readAt, at: row.createdAt, actor: row.actor, href: notificationHref(row), text: notificationSentence(row.kind, who, row.detail), detail: row.kind === "ACCOUNT" ? null : row.detail };
  });
}

export async function markAllRead(userId: string): Promise<void> {
  await db.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
}
