// Scheduled posts. A post of one's own (not a reply, a challenge or a clip) can be set to be published later, from five
// minutes to thirty days ahead. Until then it is not a post: it is kept as the editor sent it, where only its author
// sees it (You, "Scheduled"), and nothing about it is told to anyone, so no one is mentioned, notified or shown it
// early. At its time it is published as if its author pressed Publish then (lib/posts/create.ts checks it again), and
// they are told. If it cannot be published, they are told why, and it waits for them to publish it themselves or
// cancel it. Its files are kept for it (ScheduledMedia), not swept away as files never posted are
// (lib/site/housekeeping.ts).
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs/queue";
import { notify } from "@/lib/notifications";
import { createPost, PostError } from "@/lib/posts/create";
import { postInput } from "@/lib/posts/input";

/** The background job that publishes a scheduled post at its time (lib/jobs/handlers.ts). */
export const SCHEDULED_JOB = "post:scheduled";
export const SCHEDULE_SOONEST_MINUTES = 5;
export const SCHEDULE_LATEST_DAYS = 30;
/** Posts one person may have waiting at once. */
export const SCHEDULED_MAX = 20;

/** A sentence the person can act on, and the field of the editor it is about. */
export class ScheduleError extends Error {
  constructor(
    message: string,
    public readonly field?: string,
  ) {
    super(message);
  }
}

/** (one job for each time it is set for: moved, the old one finds nothing to do) */
const jobKey = (row: { id: string; publishAt: Date }) => `${row.id}:${row.publishAt.getTime()}`;

const urlOf = (created: { id: string; rootId: string }) => (created.rootId === created.id ? `/post/${created.id}` : `/post/${created.rootId}#post-${created.id}`);

/** The time asked for, or a sentence saying what is wrong with it. */
function timeOf(when: unknown, now = Date.now()): Date {
  const at = new Date(typeof when === "string" || typeof when === "number" ? when : Number.NaN);
  if (Number.isNaN(at.getTime())) throw new ScheduleError("Say when it is to be published.", "publishAt");
  if (at.getTime() < now + SCHEDULE_SOONEST_MINUTES * 60_000 - 30_000) throw new ScheduleError(`Choose a time at least ${SCHEDULE_SOONEST_MINUTES} minutes from now, or publish it now.`, "publishAt");
  if (at.getTime() > now + SCHEDULE_LATEST_DAYS * 86_400_000) throw new ScheduleError(`Choose a time within ${SCHEDULE_LATEST_DAYS} days.`, "publishAt");
  return at;
}

/**
 * Keeps a post to be published at `when` (a time the browser gives). `clientId`: the identifier its device made, as for
 * publishing: scheduled twice, it is kept once, and published once.
 */
export async function schedulePost(authorId: string, raw: unknown, when: unknown, clientId: string): Promise<{ id: string; publishAt: Date }> {
  const publishAt = timeOf(when);
  const parsed = postInput.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ScheduleError(issue?.message ?? "That post could not be saved.", issue?.path[0] ? String(issue.path[0]) : undefined);
  }
  const input = parsed.data;
  if (input.parentId || input.challenge || input.clip) throw new ScheduleError("Only a post of your own can be scheduled: a reply, a challenge or a clip is published at once.");
  if (input.event && input.event.startsAt.getTime() <= publishAt.getTime()) throw new ScheduleError("The event would have started before the post is published.", "event");
  const already = await db.scheduledPost.findUnique({ where: { clientId }, select: { id: true, authorId: true, publishAt: true } });
  if (already) {
    if (already.authorId !== authorId) throw new ScheduleError("That could not be scheduled. Please try again.");
    return { id: already.id, publishAt: already.publishAt };
  }
  if ((await db.scheduledPost.count({ where: { authorId } })) >= SCHEDULED_MAX) throw new ScheduleError(`You have ${SCHEDULED_MAX} posts waiting to be published. Publish or cancel one first.`);
  // its files, and those attached as evidence: the author's, not in a post, not kept for another
  const files = [...new Set([...input.mediaIds, ...input.claims.flatMap((claim) => claim.evidence.map((evidence) => evidence.mediaId).filter((id): id is string => Boolean(id)))])];
  if (files.length) {
    const usable = await db.mediaAsset.count({ where: { id: { in: files }, uploaderId: authorId, status: { in: ["READY", "PROCESSING"] }, postId: null, scheduledIn: { is: null } } });
    if (usable !== files.length) throw new ScheduleError("An attached file is not available. Upload it again.", "mediaIds");
  }
  const row = await db.$transaction(async (tx) => {
    const made = await tx.scheduledPost.create({ data: { authorId, post: raw as Prisma.InputJsonValue, clientId, publishAt }, select: { id: true, publishAt: true } });
    if (files.length) await tx.scheduledMedia.createMany({ data: files.map((mediaId) => ({ scheduledPostId: made.id, mediaId })) });
    return made;
  });
  await enqueue(SCHEDULED_JOB, { scheduledId: row.id }, { dedupeKey: jobKey(row), runAt: row.publishAt });
  return row;
}

/**
 * Publishes a scheduled post: at its time (the job), or when its author says "Publish now" (`byAuthor`, which then
 * throws ScheduleError with the reason it cannot be). Null when there was nothing to publish.
 */
export async function publishScheduled(scheduledId: string, options: { byAuthor?: string; now?: Date } = {}): Promise<{ postId: string; url: string } | null> {
  const row = await db.scheduledPost.findUnique({ where: { id: scheduledId }, select: { id: true, authorId: true, post: true, clientId: true, publishAt: true, problem: true } });
  if (!row || (options.byAuthor && row.authorId !== options.byAuthor)) return null;
  // (the job comes for a time: a post moved later waits for its own job, and one that failed waits for its author)
  if (!options.byAuthor && (row.problem || row.publishAt.getTime() > (options.now ?? new Date()).getTime() + 60_000)) return null;
  let created: { id: string; rootId: string };
  try {
    created = await createPost(row.authorId, row.post, { clientId: row.clientId });
  } catch (error) {
    if (!(error instanceof PostError)) throw error;   // (tried again: the queue does that)
    await db.scheduledPost.update({ where: { id: row.id }, data: { problem: error.message } });
    if (options.byAuthor) throw new ScheduleError(error.message, error.field);
    await notify({ userId: row.authorId, kind: "SCHEDULED_FAILED", detail: error.message });
    return null;
  }
  // its files are the post's now (their hold goes with it)
  await db.scheduledPost.deleteMany({ where: { id: row.id } });
  if (!options.byAuthor) await notify({ userId: row.authorId, kind: "SCHEDULED_PUBLISHED", postId: created.id });
  return { postId: created.id, url: urlOf(created) };
}

/** A scheduled post set for another time (and, if it could not be published, tried again then). */
export async function reschedule(authorId: string, scheduledId: string, when: unknown): Promise<Date> {
  const publishAt = timeOf(when);
  const row = await db.scheduledPost.findFirst({ where: { id: scheduledId, authorId }, select: { id: true, post: true } });
  if (!row) throw new ScheduleError("That post is no longer waiting to be published.");
  const startsAt = (row.post as { event?: { startsAt?: string } } | null)?.event?.startsAt;
  if (startsAt && new Date(startsAt).getTime() <= publishAt.getTime()) throw new ScheduleError("The event would have started before the post is published.", "publishAt");
  await db.scheduledPost.update({ where: { id: row.id }, data: { publishAt, problem: null } });
  await enqueue(SCHEDULED_JOB, { scheduledId: row.id }, { dedupeKey: jobKey({ id: row.id, publishAt }), runAt: publishAt });
  return publishAt;
}

/** Cancels a scheduled post: what was written goes, and its files are no longer kept for it. */
export async function cancelScheduled(authorId: string, scheduledId: string): Promise<boolean> {
  return (await db.scheduledPost.deleteMany({ where: { id: scheduledId, authorId } })).count > 0;
}

export type ScheduledView = { id: string; publishAt: Date; problem: string | null; headline: string | null; body: string; files: number };

/** A person's scheduled posts, the soonest first. */
export async function scheduledOf(authorId: string): Promise<ScheduledView[]> {
  const rows = await db.scheduledPost.findMany({ where: { authorId }, orderBy: { publishAt: "asc" }, select: { id: true, publishAt: true, problem: true, post: true, _count: { select: { media: true } } } });
  return rows.map((row) => {
    const post = (row.post ?? {}) as { headline?: unknown; body?: unknown };
    return { id: row.id, publishAt: row.publishAt, problem: row.problem, headline: typeof post.headline === "string" && post.headline ? post.headline : null, body: typeof post.body === "string" ? post.body : "", files: row._count.media };
  });
}
