// The check-in timer (the owner's spec, 29 October 2026: "Check-in timer: set a timer while reporting; if you don't
// check in, your emergency contacts are alerted"). A reporter sets it before going somewhere; if they have not checked in
// by then, their emergency contacts on Prosophic are told (CHECK_IN_MISSED: always told, through quiet hours too). One at
// a time. It runs on the server, so it holds whatever happens to their phone. Text messages to a phone number would need
// a paid service: the owner's to decide.
import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs/queue";
import { notify } from "@/lib/notifications";
import { SafetyError } from "@/lib/safety/panic";

export const CHECK_IN_JOB = "safety.check-in";
/** The choices, in minutes. */
export const CHECK_IN_MINUTES = [30, 60, 120, 240, 480] as const;
export const CHECK_IN_NOTE_MAX = 200;

/** The timer running, if any. */
export function runningCheckIn(userId: string, now = new Date()) {
  return db.checkIn.findFirst({ where: { userId, doneAt: null, missedAt: null, dueAt: { gt: now } }, orderBy: { dueAt: "desc" }, select: { id: true, dueAt: true, note: true } });
}

/** Sets the timer. It needs someone to tell: an emergency contact. */
export async function startCheckIn(userId: string, minutes: number, note: string, now = new Date()): Promise<Date> {
  if (!(CHECK_IN_MINUTES as readonly number[]).includes(minutes)) throw new SafetyError("Choose one of the times.");
  if (!(await db.emergencyContact.count({ where: { userId } }))) throw new SafetyError("Add an emergency contact first: they are who would be told.");
  await db.checkIn.updateMany({ where: { userId, doneAt: null, missedAt: null }, data: { doneAt: now } });
  const dueAt = new Date(now.getTime() + minutes * 60_000);
  const made = await db.checkIn.create({ data: { userId, dueAt, note: note.trim().slice(0, CHECK_IN_NOTE_MAX) || null }, select: { id: true } });
  await enqueue(CHECK_IN_JOB, { checkInId: made.id }, { dedupeKey: made.id, runAt: dueAt });
  return dueAt;
}

/** Checks in: nobody is told. */
export async function checkIn(userId: string, now = new Date()): Promise<void> {
  await db.checkIn.updateMany({ where: { userId, doneAt: null, missedAt: null }, data: { doneAt: now } });
}

/** The timer has run out (the background job, at its time): unless they checked in, their contacts are told. */
export async function missedCheckIn(checkInId: string, now = new Date()): Promise<number> {
  const timer = await db.checkIn.findUnique({ where: { id: checkInId }, select: { userId: true, doneAt: true, missedAt: true, note: true, dueAt: true } });
  if (!timer || timer.doneAt || timer.missedAt || timer.dueAt > now) return 0;
  await db.checkIn.update({ where: { id: checkInId }, data: { missedAt: now } });
  const contacts = await db.emergencyContact.findMany({ where: { userId: timer.userId }, select: { contactId: true } });
  let told = 0;
  for (const { contactId } of contacts) if (await notify({ userId: contactId, kind: "CHECK_IN_MISSED", actorId: timer.userId, detail: timer.note })) told += 1;
  return told;
}
