// The background queue: work that must not hold up a request (fact-checks, re-ranking). Rows in the Job table; a
// worker takes the oldest one that is due, runs it, and records what happened. No outside service is needed.
//
// - The same piece of work is not queued twice (`dedupeKey`).
// - A job that fails is tried again later, a little later each time, and marked FAILED after its last attempt.
// - A job left RUNNING by a worker that died is given back to the queue.
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

export type JobHandler = (payload: Record<string, unknown>) => Promise<void>;
export type JobHandlers = Record<string, JobHandler>;

const STALE_AFTER_MS = 10 * 60 * 1000;
const backoffMs = (attempts: number) => Math.min(60 * 60 * 1000, attempts * attempts * 30 * 1000);

/** Adds a job. Returns false when the same work (type + dedupeKey) is already there. */
export async function enqueue(type: string, payload: Record<string, unknown>, options: { dedupeKey?: string; runAt?: Date } = {}): Promise<boolean> {
  if (options.dedupeKey) {
    const existing = await db.job.findUnique({ where: { type_dedupeKey: { type, dedupeKey: options.dedupeKey } }, select: { id: true } });
    if (existing) return false;
  }
  try {
    await db.job.create({ data: { type, payload: payload as Prisma.InputJsonValue, dedupeKey: options.dedupeKey ?? null, runAt: options.runAt ?? new Date() } });
    return true;
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return false;   // queued by someone else between the check and the insert
    throw error;
  }
}

/** Takes the oldest job that is due, if any, marking it as this worker's. */
export async function claimNext(workerId: string, now = new Date()): Promise<{ id: string; type: string; payload: Record<string, unknown>; attempts: number } | null> {
  // (jobs a dead worker left behind go back in the queue first)
  await db.job.updateMany({ where: { status: "RUNNING", lockedAt: { lt: new Date(now.getTime() - STALE_AFTER_MS) } }, data: { status: "QUEUED", lockedAt: null, lockedBy: null } });
  for (let tries = 0; tries < 5; tries += 1) {
    const next = await db.job.findFirst({ where: { status: "QUEUED", runAt: { lte: now } }, orderBy: [{ runAt: "asc" }, { createdAt: "asc" }] });
    if (!next) return null;
    // Only one worker's update matches a row that is still QUEUED: that worker has the job.
    const claimed = await db.job.updateMany({ where: { id: next.id, status: "QUEUED" }, data: { status: "RUNNING", lockedAt: now, lockedBy: workerId, attempts: { increment: 1 } } });
    if (claimed.count === 1) return { id: next.id, type: next.type, payload: (next.payload ?? {}) as Record<string, unknown>, attempts: next.attempts + 1 };
  }
  return null;
}

/** Runs one job if one is due. Returns whether it ran one. */
export async function runOne(handlers: JobHandlers, workerId: string, now = new Date()): Promise<boolean> {
  const job = await claimNext(workerId, now);
  if (!job) return false;
  const handler = handlers[job.type];
  try {
    if (!handler) throw new Error(`no handler for job type "${job.type}"`);
    await handler(job.payload);
    await db.job.update({ where: { id: job.id }, data: { status: "DONE", finishedAt: new Date(), lockedAt: null, lockedBy: null, lastError: null } });
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 1000);
    const row = await db.job.findUnique({ where: { id: job.id }, select: { maxAttempts: true } });
    const exhausted = !handler || job.attempts >= (row?.maxAttempts ?? 5);
    await db.job.update({
      where: { id: job.id },
      data: exhausted
        ? { status: "FAILED", finishedAt: new Date(), lockedAt: null, lockedBy: null, lastError: message }
        : { status: "QUEUED", runAt: new Date(Date.now() + backoffMs(job.attempts)), lockedAt: null, lockedBy: null, lastError: message },
    });
  }
  return true;
}

/** Runs every job that is due right now (used by tests and by the seed script). */
export async function drain(handlers: JobHandlers, workerId = "drain", limit = 500): Promise<number> {
  let ran = 0;
  while (ran < limit && (await runOne(handlers, workerId))) ran += 1;
  return ran;
}
