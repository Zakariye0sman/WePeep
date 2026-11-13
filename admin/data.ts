// What the portal's pages read. All of it straight from the database the live site uses, with two limits that are the
// site's own promises (the Privacy Policy): no private message is ever shown, except one that someone in its
// conversation reported (and then only that message), and no file is shown that belongs only to unreported messages.

import { keptForChildSafety } from "@/lib/safety/child-safety";
import type { Prisma } from "@/generated/prisma/client";
import { databaseAddress, db } from "@/lib/db";

const DAY = 86_400_000;
/** The most rows a list shows at once. */
export const LIST_MAX = 200;

export type Admin = { id: string; username: string | null; role: "USER" | "MODERATOR" | "ADMIN" };

/** The administrator the portal acts as: the one named by ADMIN_USERNAME, or else the first made. Null if there is none. */
export async function actingAdmin(): Promise<Admin | null> {
  const named = process.env.ADMIN_USERNAME?.trim().replace(/^@/, "").toLowerCase();
  return db.user.findFirst({ where: { role: "ADMIN", ...(named ? { username: named } : {}) }, orderBy: { createdAt: "asc" }, select: { id: true, username: true, role: true } });
}

/** The database the portal works on (from DATABASE_URL), for the foot of every page: where it is and its name, never
 *  its password. */
export function databaseName(): string {
  const address = new URL(databaseAddress());
  return `${address.hostname}${address.port ? `:${address.port}` : ""}${address.pathname}`;
}

/** Whether the database answers. */
export async function databaseAnswers(): Promise<boolean> {
  try {
    await db.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

/** What is waiting: for the counts beside Flags and Feedback. */
export async function waiting() {
  const [openFlags, newFeedback] = await Promise.all([db.flag.count({ where: { status: "OPEN" } }), db.feedback.count({ where: { status: "NEW" } })]);
  return { openFlags, newFeedback };
}

const person = { select: { id: true, username: true } } as const;

/** A post as a list shows it. */
export const postRow = {
  id: true,
  type: true,
  clip: true,
  headline: true,
  body: true,
  createdAt: true,
  parentId: true,
  removedAt: true,
  removalReason: true,
  author: person,
  _count: { select: { flags: { where: { status: "OPEN" } }, replies: true } },
} satisfies Prisma.PostSelect;

export async function overview(now = new Date()) {
  const week = new Date(now.getTime() - 7 * DAY);
  const live = { removedAt: null };
  const [people, newPeople, posts, newPosts, clips, replies, takenDown, conversations, messages, openFlags, newFeedback, jobs, latestPeople, latestPosts, oldestFlags] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { createdAt: { gte: week } } }),
    db.post.count({ where: { ...live, parentId: null } }),
    db.post.count({ where: { ...live, parentId: null, createdAt: { gte: week } } }),
    db.post.count({ where: { ...live, clip: true } }),
    db.post.count({ where: { ...live, parentId: { not: null } } }),
    db.post.count({ where: { removalReason: { not: null } } }),
    db.conversation.count(),
    db.message.count(),
    db.flag.count({ where: { status: "OPEN" } }),
    db.feedback.count({ where: { status: "NEW" } }),
    db.job.groupBy({ by: ["status"], _count: { _all: true } }),
    db.user.findMany({ orderBy: { createdAt: "desc" }, take: 6, select: { id: true, username: true, displayName: true, role: true, createdAt: true } }),
    db.post.findMany({ where: { parentId: null }, orderBy: { createdAt: "desc" }, take: 8, select: postRow }),
    db.flag.findMany({ where: { status: "OPEN" }, orderBy: { createdAt: "asc" }, take: 5, select: { id: true, kind: true, reason: true, createdAt: true } }),
  ]);
  const jobCount = (status: string) => jobs.find((row) => row.status === status)?._count._all ?? 0;
  return {
    counts: { people, newPeople, posts, newPosts, clips, replies, takenDown, conversations, messages, openFlags, newFeedback },
    jobs: { queued: jobCount("QUEUED"), running: jobCount("RUNNING"), failed: jobCount("FAILED") },
    latestPeople,
    latestPosts,
    oldestFlags,
  };
}

/** Whether an address answers, and how fast. */
async function answers(url: string): Promise<{ ok: boolean; ms: number }> {
  const started = Date.now();
  try {
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5000) });
    await response.body?.cancel();
    return { ok: response.status < 500, ms: Date.now() - started };
  } catch {
    return { ok: false, ms: Date.now() - started };
  }
}

/** The live site on this computer, prosophic.com from outside, the database file, and work that failed. */
export async function system() {
  const local = process.env.ADMIN_LIVE_URL ?? "http://127.0.0.1:3200";
  const online = process.env.AUTH_URL && /^https:/.test(process.env.AUTH_URL) ? process.env.AUTH_URL.replace(/\/$/, "") : null;
  const file = databaseName();
  const [site, world, size, failed] = await Promise.all([
    answers(`${local}/manifest.webmanifest`),
    online ? answers(`${online}/manifest.webmanifest`) : Promise.resolve(null),
    db.$queryRaw<{ size: bigint }[]>`SELECT pg_database_size(current_database()) AS size`.then((rows) => Number(rows[0].size), () => null),
    db.job.findMany({ where: { status: "FAILED" }, orderBy: { finishedAt: "desc" }, take: 5, select: { id: true, type: true, lastError: true, finishedAt: true, attempts: true } }),
  ]);
  return { local, online, site, world, file, size, failed };
}

const flagTarget = {
  id: true,
  kind: true,
  status: true,
  reason: true,
  resolution: true,
  createdAt: true,
  resolvedAt: true,
  raisedBy: person,
  resolvedBy: person,
  post: { select: { id: true, headline: true, body: true, clip: true, removedAt: true, author: person, media: { select: { id: true, kind: true }, take: 1 } } },
  // (a reported message: the one message, and nothing else of its conversation)
  message: { select: { id: true, body: true, sharedUrl: true, removedAt: true, createdAt: true, sender: person, media: { select: { id: true, kind: true } } } },
  factCheck: { select: { id: true, rating: true, supersededAt: true, claim: { select: { text: true, postId: true } } } },
} satisfies Prisma.FlagSelect;

export async function flags(show: "open" | "decided") {
  return db.flag.findMany({
    where: show === "open" ? { status: "OPEN" } : { status: { not: "OPEN" } },
    orderBy: show === "open" ? { createdAt: "asc" } : { resolvedAt: "desc" },
    take: LIST_MAX,
    select: flagTarget,
  });
}

export type PostShow = "posts" | "replies" | "clips" | "down";

export async function posts(show: PostShow, query: string) {
  const words = query.trim().slice(0, 200);
  const where: Prisma.PostWhereInput = {
    ...(show === "posts" ? { parentId: null } : {}),
    ...(show === "replies" ? { parentId: { not: null } } : {}),
    ...(show === "clips" ? { clip: true } : {}),
    ...(show === "down" ? { removedAt: { not: null } } : {}),
    ...(words ? { OR: [{ headline: { contains: words, mode: "insensitive" as const } }, { body: { contains: words, mode: "insensitive" as const } }, { author: { username: { contains: words.replace(/^@/, "").toLowerCase() } } }] } : {}),
  };
  return db.post.findMany({ where, orderBy: { createdAt: "desc" }, take: LIST_MAX, select: postRow });
}

export async function post(id: string) {
  return db.post.findUnique({
    where: { id },
    select: {
      id: true,
      type: true,
      clip: true,
      headline: true,
      body: true,
      createdAt: true,
      eventAt: true,
      editedAt: true,
      removedAt: true,
      removalReason: true,
      removalNote: true,
      parentId: true,
      rootId: true,
      preciseLocationOptIn: true,
      preciseLatitude: true,
      preciseLongitude: true,
      preciseLabel: true,
      author: person,
      removedBy: person,
      location: { select: { name: true, region: true, country: true } },
      media: { select: { id: true, kind: true, mimeType: true, width: true, height: true, durationSeconds: true, metadataStripped: true, faceBlurApplied: true, status: true } },
      claims: { orderBy: { position: "asc" }, select: { id: true, text: true, status: true, evidence: { select: { id: true, type: true, url: true, title: true, mediaId: true, submittedBy: person } } } },
      revisions: { orderBy: { replacedAt: "desc" }, select: { id: true, headline: true, body: true, replacedAt: true } },
      flags: { orderBy: { createdAt: "desc" }, select: { id: true, kind: true, status: true, reason: true, resolution: true, createdAt: true, resolvedAt: true, raisedBy: person, resolvedBy: person } },
      _count: { select: { replies: true } },
    },
  });
}

export async function people(query: string) {
  const words = query.trim().replace(/^@/, "").slice(0, 200);
  return db.user.findMany({
    where: words ? { OR: [{ username: { contains: words.toLowerCase() } }, { displayName: { contains: words, mode: "insensitive" as const } }, { email: { contains: words, mode: "insensitive" as const } }] } : {},
    orderBy: { createdAt: "desc" },
    take: LIST_MAX,
    select: { id: true, username: true, displayName: true, email: true, role: true, createdAt: true, lastActiveAt: true, _count: { select: { posts: true, flagsRaised: true } } },
  });
}

export async function personDetail(id: string) {
  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      username: true,
      displayName: true,
      email: true,
      bio: true,
      role: true,
      createdAt: true,
      lastActiveAt: true,
      onboardedAt: true,
      termsVersion: true,
      termsAcceptedAt: true,
      verifiedAs: true,
      messagesFrom: true,
      searchable: true,
      homeLocation: { select: { name: true } },
      accounts: { select: { provider: true } },
      _count: { select: { posts: true, sessions: true, followers: true, following: { where: { topicId: null } }, flagsRaised: true, messagesSent: true, blockedBy: true } },
    },
  });
  if (!user) return null;
  const [latestPosts, flagsOnTheirPosts, flagsTheyRaised] = await Promise.all([
    db.post.findMany({ where: { authorId: id }, orderBy: { createdAt: "desc" }, take: 30, select: postRow }),
    db.flag.findMany({ where: { post: { authorId: id } }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, kind: true, status: true, reason: true, createdAt: true, postId: true } }),
    db.flag.findMany({ where: { raisedById: id }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, kind: true, status: true, reason: true, createdAt: true, postId: true } }),
  ]);
  return { user, latestPosts, flagsOnTheirPosts, flagsTheyRaised };
}

/** How many administrators there are (the last one cannot be taken away). */
export const adminCount = () => db.user.count({ where: { role: "ADMIN" } });

/** Requests from authorities, the latest first: all there is to them is what can be counted (lib/site/authority-requests.ts). */
export function authorityRequests() {
  return db.authorityRequest.findMany({ orderBy: { receivedAt: "desc" }, take: 200, select: { id: true, receivedAt: true, source: true, kind: true, outcome: true } });
}

/**
 * A file the portal may show: one in a post, a profile picture, evidence, or a photo in a message someone reported.
 * Null for anything else (a photo in a conversation nobody reported is private to that conversation).
 */
export async function shownMedia(id: string): Promise<{ storageKey: string; mimeType: string } | null> {
  const asset = await db.mediaAsset.findUnique({
    where: { id },
    select: {
      storageKey: true,
      mimeType: true,
      postId: true,
      avatarOf: { select: { id: true } },
      _count: { select: { evidence: true, counterEvidence: true } },
      messages: { where: { flags: { some: {} } }, select: { id: true }, take: 1 },
    },
  });
  if (!asset) return null;
  // (never a file kept for a child-safety report: lib/safety/child-safety.ts)
  if ((await keptForChildSafety([asset.storageKey])).size > 0) return null;
  const shown = asset.postId !== null || asset.avatarOf !== null || asset._count.evidence > 0 || asset._count.counterEvidence > 0 || asset.messages.length > 0;
  return shown ? { storageKey: asset.storageKey, mimeType: asset.mimeType } : null;
}
