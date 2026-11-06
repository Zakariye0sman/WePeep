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
import { PUSH_NOTIFICATION_JOB, pushReady } from "@/lib/notifications/push-jobs";
import { tell } from "@/lib/notifications/live";

export type { NotificationKind };

const DETAIL_MAX = 200;

/** The kinds a person may switch off, as the choices Settings offers. (One choice may cover several kinds.) */
export const NOTIFICATION_CHOICES = [
  { key: "FOLLOW", label: "New followers", kinds: ["FOLLOW"] },
  { key: "LIKE", label: "Likes on your posts", kinds: ["LIKE"] },
  { key: "REPLY", label: "Replies to your posts", kinds: ["REPLY"] },
  { key: "MENTION", label: "Mentions of you", kinds: ["MENTION"] },
  { key: "REPOST", label: "Reposts and quotes of your posts", kinds: ["REPOST", "QUOTE"] },
  { key: "EVIDENCE", label: "Evidence and challenges on your claims", kinds: ["CHALLENGE", "EVIDENCE_FOR", "EVIDENCE_AGAINST"] },
  { key: "ANALYSIS", label: "Analyses of your claims", kinds: ["ANALYSIS"] },
  { key: "EVENTS", label: "Reminders of events you are going to", kinds: ["EVENT_SOON"] },
  { key: "CORROBORATED", label: "People who saw what you reported", kinds: ["CORROBORATED"] },
  { key: "CORRECTION", label: "Corrections to posts you saw or shared", kinds: ["CORRECTION"] },
  { key: "EVENT_UPDATE", label: "News on events you follow", kinds: ["EVENT_UPDATE"] },
  { key: "QUESTION_ANSWERED", label: "Answers to your questions on events", kinds: ["QUESTION_ANSWERED"] },
  { key: "MARKED_SAFE", label: "Friends marking themselves safe", kinds: ["MARKED_SAFE"] },
  { key: "COVERAGE", label: "Requests to cover events near you, and offers to cover yours", kinds: ["COVERAGE_REQUEST", "COVERAGE_CLAIMED"] },
  { key: "COMMENT_WAITING", label: "Comments waiting for your approval", kinds: ["COMMENT_WAITING"] },
  { key: "RECAP", label: "Your week's recap: how your reports were seen", kinds: ["IMPACT_RECAP"] },
  { key: "ASKED_NEARBY", label: "Questions from people near your place", kinds: ["ASKED_NEARBY"] },
  { key: "TEAM", label: "Your team at a news outlet, and tips sent to it", kinds: ["TEAM_INVITE", "TEAM_JOINED", "TEAM_SUBMITTED", "TEAM_DECIDED", "TIP_RECEIVED"] },
] as const satisfies readonly { key: string; label: string; kinds: readonly NotificationKind[] }[];

export type NotificationChoice = (typeof NOTIFICATION_CHOICES)[number]["key"];
const CHOICE_KEYS = NOTIFICATION_CHOICES.map((choice) => choice.key) as readonly string[];

/** Always told, whatever the person has switched off. */
export const ALWAYS_TOLD: readonly NotificationKind[] = ["FOOTAGE_CREDITED", "CREDITED_ORIGINAL", "SIGN_IN", "ACCOUNT", "POST_REMOVED", "POST_RESTORED", "FLAG_DECIDED", "SCHEDULED_PUBLISHED", "SCHEDULED_FAILED", "VERDICT", "APPEAL_DECIDED", "PANIC", "EMERGENCY_CONTACT", "BLUR_ASKED", "COLLAB_INVITE", "COLLAB_ACCEPTED", "BRIEFING", "FIRST_REPORT", "CHECK_IN_MISSED"];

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
export async function notify(note: { userId: string | null | undefined; kind: NotificationKind; actorId?: string | null; postId?: string | null; claimId?: string | null; incidentId?: string | null; detail?: string | null }): Promise<boolean> {
  if (!note.userId || note.userId === note.actorId) return false;
  // (what someone a person has blocked, or muted, does is not put in front of them)
  if (note.actorId && (await db.block.count({ where: { blockerId: note.userId, blockedId: note.actorId } })) > 0) return false;
  if (note.actorId && (await db.mute.count({ where: { muterId: note.userId, mutedId: note.actorId } })) > 0) return false;
  if (!ALWAYS_TOLD.includes(note.kind)) {
    const person = await db.user.findUnique({ where: { id: note.userId }, select: { mutedNotifications: true } });
    if (!person || isMuted(note.kind, person.mutedNotifications)) return false;
    // (nor anything on a post, or in its thread, they turned notifications off for: lib/notifications/post-mutes.ts)
    if (note.postId && (await db.postMute.count({ where: { userId: note.userId, post: { OR: [{ id: note.postId }, { thread: { some: { id: note.postId } } }] } } })) > 0) return false;
  }
  const detail = note.detail ? note.detail.replace(/\s+/g, " ").trim().slice(0, DETAIL_MAX) : null;
  const made = await db.notification.create({
    data: { userId: note.userId, kind: note.kind, actorId: note.actorId ?? null, postId: note.postId ?? null, claimId: note.claimId ?? null, incidentId: note.incidentId ?? null, detail },
    select: { id: true },
  });
  tell(note.userId, { what: "notification" });   // (a page they have open shows it at once)
  // ...and their phones, where they turned that on (lib/notifications/push.ts), sent in the background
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
/** (`anonymous`: the post does not say who wrote it, and nor does the notification: lib/posts/anonymous.ts) */
export async function notifyMentions(authorId: string, postId: string, text: string, alreadyTold: readonly (string | null | undefined)[] = [], { anonymous = false } = {}): Promise<number> {
  const names = mentionsIn(text);
  if (names.length === 0) return 0;
  const people = await db.user.findMany({ where: { username: { in: names }, id: { notIn: [authorId, ...alreadyTold.filter((id): id is string => Boolean(id))] } }, select: { id: true, mentionsFrom: true } });
  let told = 0;
  for (const person of people) {
    if (person.mentionsFrom === "NOBODY") continue;
    if ((await db.block.count({ where: { OR: [{ blockerId: person.id, blockedId: authorId }, { blockerId: authorId, blockedId: person.id }] } })) > 0) continue;
    if (person.mentionsFrom === "FOLLOWING" && !(await db.follow.findFirst({ where: { followerId: person.id, userId: authorId }, select: { id: true } }))) continue;
    if (await notify({ userId: person.id, kind: "MENTION", actorId: anonymous ? null : authorId, postId, detail: text })) told += 1;
  }
  return told;
}

// ---------------------------------------------------------------- reading them

export async function unreadNotificationCount(userId: string): Promise<number> {
  return db.notification.count({ where: { userId, readAt: null } });
}

type Person = { username: string | null; displayName: string | null; avatarId: string | null };

export type ShownNotification = {
  id: string;
  kind: NotificationKind;
  unread: boolean;
  /** When (the newest, for a line that says what several people did). */
  at: Date;
  actor: Person | null;
  /** Who, the newest first: one, or several for a line like "Ana and 3 others liked your post" (their pictures, up to 3). */
  actors: Person[];
  /** How many people the line is about. */
  count: number;
  /** Where it leads. */
  href: string;
  /** What happened, in words. */
  text: string;
  detail: string | null;
};

/**
 * What is told many times over about the same thing, said once (the owner, 15 October 2026: "Grouping ('Ana and 3
 * others liked…')"): likes on one post, reposts of one post, new followers, close together in time. A reply or a
 * mention has words of its own, and is never folded into another.
 */
const GROUPED: readonly NotificationKind[] = ["LIKE", "REPOST", "FOLLOW"];
/** How far apart in time (from the newest) what is folded into one line may be. */
const GROUP_HOURS = 24;
/** The Mentions list: what people said to the person or about them. */
const MENTION_KINDS: readonly NotificationKind[] = ["MENTION", "REPLY"];

/** Which of a person's notifications a list shows. */
export type NotificationsShown = "all" | "mentions";

function nameOf(person: { username: string | null; displayName: string | null } | null): string {
  return person ? person.displayName || (person.username ? `@${person.username}` : "Someone") : "Someone";
}

/** Who did it, said as one name: "Ana", "Ana and Ben", "Ana and 3 others". */
export function namesTogether(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "Someone";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]} and ${names.length - 1} others`;
}

/** The people in rows, the newest first, each once. */
function distinct<T extends { actorId: string | null; actor: Person | null }>(rows: readonly T[]): Person[] {
  const seen = new Set<string>();
  const people: Person[] = [];
  for (const row of rows) {
    if (!row.actor || !row.actorId || seen.has(row.actorId)) continue;
    seen.add(row.actorId);
    people.push(row.actor);
  }
  return people;
}

/** What happened, in words: the same on the Notifications screen and on a phone (lib/notifications/push.ts). */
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
    case "QUOTE":
      return `${who} quoted your post`;
    case "NEARBY":
      return `${who} reported from your place`;
    case "EVENT_SOON":
      return "A gathering you are going to starts within the hour";
    case "SCHEDULED_PUBLISHED":
      return "Your scheduled post was published";
    case "SCHEDULED_FAILED":
      return `Your scheduled post could not be published${detail ? `: ${detail}` : ""}`;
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
    // (retired on 5 November 2026 with stories and broadcast channels: never made now, and those made were deleted)
    case "STORY_LIKE":
    case "CHANNEL_POST":
      return "Something that is no longer on WePeop";
    case "CONTEXT_ADDED":
      return "A moderator added context to your post";
    case "CORROBORATED":
      return detail === "on scene" ? `${who} saw this too, on scene` : `${who} saw what you reported too`;
    case "VERDICT":
      return detail === "withdrawn" ? "A verifier withdrew the label on your post" : `A verifier labelled your post ${detail ?? ""}`.trim();
    case "CORRECTION":
      return `A post you saw or shared was ${detail ?? "corrected"}`;
    case "APPEAL_DECIDED":
      return `Your appeal against the label on your post was ${detail ?? "decided"}`;
    case "EVENT_UPDATE":
      return `News on an event you follow${detail ? `: ${detail}` : ""}`;
    case "QUESTION_ANSWERED":
      return `${who} answered your question on an event`;
    case "MARKED_SAFE":
      return `${who} marked themselves safe${detail ? ` near ${detail}` : ""}`;
    case "COVERAGE_REQUEST":
      return `Anyone nearby? ${who} asked for an event near you to be covered${detail ? `: ${detail}` : ""}`;
    case "COVERAGE_CLAIMED":
      return `${who} offered to cover the event you asked about`;
    case "PANIC":
      return `${who} pressed their panic button. Check on them if you can`;
    case "EMERGENCY_CONTACT":
      return `${who} made you one of their emergency contacts: you will be told if they press their panic button`;
    case "COMMENT_WAITING":
      return `${who} commented on your post: it waits for your approval`;
    case "BLUR_ASKED":
      return "Someone shown in your post asked to be blurred. Please blur them, or take the post down";
    case "TEAM_INVITE":
      return `${who} asked you to join their team`;
    case "TEAM_JOINED":
      return `${who} joined your team`;
    case "TEAM_SUBMITTED":
      return `${who} sent a report to the desk`;
    case "TEAM_DECIDED":
      return detail ? `${who} sent your report back: ${detail}` : `${who} published your report`;
    case "FOOTAGE_CREDITED":
      return "Someone posted your footage again. A moderator confirmed it, and their post now says you posted it first";
    case "CREDITED_ORIGINAL":
      return "A moderator found that someone else posted this footage first. Your post now says so";
    case "COLLAB_INVITE":
      return `${who} asked you to be a co-author of their post`;
    case "COLLAB_ACCEPTED":
      return `${who} is now a co-author of your post`;
    case "SEARCH_ALERT":
      return `A new post for "${detail ?? ""}", a search you saved`;
    case "FOLLOWED_POSTED":
      return `${who} posted`;
    case "TIP_RECEIVED":
      return `A tip came for @${detail ?? "your outlet"}`;
    case "BRIEFING":
      return "Your daily briefing is ready";
    case "IMPACT_RECAP":
      return `Your week: ${detail ?? "see how your reports did"}`;
    // (retired on 5 November 2026, with thanks and helpful votes on comments: never made now)
    case "THANKED":
      return `${who} thanked you for your report`;
    case "COMMENT_HELPFUL":
      return `${who} found your comment helpful`;
    case "FIRST_REPORT":
      return "Your first report is up. Thank you for reporting: here is how to report safely and well";
    case "ASKED_NEARBY":
      return `Someone near you asks: ${detail ?? "what's happening?"}`;
    case "CHECK_IN_MISSED":
      return `${who} did not check in when they said they would.${detail ? ` They said: ${detail}.` : ""} Check on them if you can`;
  }
}

/** Where a notification leads: the same from the Notifications screen and from a phone (lib/notifications/push.ts). */
export function notificationHref(row: { kind: NotificationKind; claimId: string | null; incidentId?: string | null; detail?: string | null; actor: { username: string | null } | null; post: { id: string; rootId: string | null } | null }): string {
  const thread = row.post ? row.post.rootId ?? row.post.id : null;
  if (row.incidentId) return `/events/${row.incidentId}${row.kind === "QUESTION_ANSWERED" ? "#questions" : ""}`;
  if (row.kind === "SIGN_IN" || row.kind === "ACCOUNT") return "/settings#settings-account";
  if ((row.kind === "FOLLOW" || row.kind === "PANIC" || row.kind === "EMERGENCY_CONTACT") && row.actor?.username) return `/u/${row.actor.username}`;
  if (row.kind === "FLAG_DECIDED") return "/transparency#record";
  if (row.kind === "SCHEDULED_FAILED") return "/outbox#scheduled";
  if (row.kind === "BRIEFING") return "/briefing";
  if (row.kind === "IMPACT_RECAP") return "/you/dashboard";
  if (row.kind === "FIRST_REPORT") return "/help#how-to-report";
  if (row.kind === "TEAM_INVITE" || row.kind === "TEAM_JOINED" || row.kind === "TEAM_SUBMITTED" || (row.kind === "TEAM_DECIDED" && !thread)) return "/you/team";
  if (row.kind === "CHECK_IN_MISSED" && row.actor?.username) return `/u/${row.actor.username}`;
  if (row.kind === "TIP_RECEIVED" && row.detail) return `/you/team/${encodeURIComponent(row.detail)}#tips`;
  if (thread && row.post) return `/post/${thread}${row.claimId ? `#claim-${row.claimId}` : row.post.rootId ? `#post-${row.post.id}` : ""}`;
  return "/";
}

const rowSelect = {
  id: true,
  kind: true,
  readAt: true,
  createdAt: true,
  claimId: true,
  incidentId: true,
  detail: true,
  actorId: true,
  actor: { select: { username: true, displayName: true, avatarId: true } },
  post: { select: { id: true, rootId: true } },
} as const;

/**
 * A person's notifications, the newest first: likes on one post, reposts of one post and new followers close together
 * in time said in one line. `show`: all of them, or the Mentions list. `me`: the person's username (where a line about
 * several new followers leads: their list).
 */
export async function notificationsFor(userId: string, { show = "all", me = null, limit = 100 }: { show?: NotificationsShown; me?: string | null; limit?: number } = {}): Promise<ShownNotification[]> {
  const rows = await db.notification.findMany({
    where: { userId, ...(show === "mentions" ? { kind: { in: [...MENTION_KINDS] } } : {}) },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: rowSelect,
  });
  // (each line: the rows it says, the newest first; a folded one stays where its newest is)
  const lines: (typeof rows)[] = [];
  const open = new Map<string, typeof rows>();
  for (const row of rows) {
    if (!GROUPED.includes(row.kind)) {
      lines.push([row]);
      continue;
    }
    const key = `${row.kind}:${row.post?.id ?? ""}`;
    const line = open.get(key);
    if (line && line[0].createdAt.getTime() - row.createdAt.getTime() <= GROUP_HOURS * 3_600_000) {
      line.push(row);
      continue;
    }
    const fresh = [row];
    open.set(key, fresh);
    lines.push(fresh);
  }
  return lines.map((line) => {
    const row = line[0];
    const actors = distinct(line);
    const count = Math.max(1, actors.length);
    const many = count > 1;
    return {
      id: row.id,
      kind: row.kind,
      unread: line.some((one) => !one.readAt),
      at: row.createdAt,
      actor: row.actor,
      actors: actors.length ? actors : row.actor ? [row.actor] : [],
      count,
      href: many && row.kind === "FOLLOW" && me ? `/u/${me}/follows?tab=followers` : notificationHref(row),
      text: notificationSentence(row.kind, many ? namesTogether(actors.map(nameOf)) : nameOf(row.actor), row.detail),
      // (what an account notice says IS its detail: it is not repeated under it)
      detail: row.kind === "ACCOUNT" ? null : row.detail,
    };
  });
}

/** Marks a person's notifications seen: all of them, or those the Mentions list shows. */
export async function markAllRead(userId: string, show: NotificationsShown = "all"): Promise<void> {
  await db.notification.updateMany({ where: { userId, readAt: null, ...(show === "mentions" ? { kind: { in: [...MENTION_KINDS] } } : {}) }, data: { readAt: new Date() } });
}

/**
 * What a phone is told of a notification (lib/notifications/push.ts): the same words as the screen, and where it leads. Likes on
 * one post, reposts of one post and new followers not yet seen are said in one line ("Ana and 3 others liked your
 * post") that replaces the one before on the phone (its tag). Null when it was seen already, on another screen.
 */
export async function phoneWords(notificationId: string): Promise<{ userId: string; body: string; url: string; tag: string } | null> {
  const row = await db.notification.findUnique({ where: { id: notificationId }, select: { ...rowSelect, userId: true, user: { select: { username: true } } } });
  if (!row || row.readAt) return null;
  if (!GROUPED.includes(row.kind)) {
    return { userId: row.userId, body: notificationSentence(row.kind, nameOf(row.actor), row.detail), url: notificationHref(row), tag: `notification-${row.id}` };
  }
  const unseen = await db.notification.findMany({
    where: { userId: row.userId, kind: row.kind, postId: row.post?.id ?? null, readAt: null, createdAt: { gte: new Date(row.createdAt.getTime() - GROUP_HOURS * 3_600_000), lte: row.createdAt } },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { actorId: true, actor: { select: { username: true, displayName: true, avatarId: true } } },
  });
  const names = distinct(unseen).map(nameOf);
  const many = names.length > 1;
  return {
    userId: row.userId,
    body: notificationSentence(row.kind, many ? namesTogether(names) : nameOf(row.actor), row.detail),
    url: many && row.kind === "FOLLOW" && row.user.username ? `/u/${row.user.username}/follows?tab=followers` : notificationHref(row),
    tag: `${row.kind.toLowerCase()}-${row.post?.id ?? "you"}`,
  };
}
