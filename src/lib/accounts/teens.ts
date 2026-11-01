// Accounts for people under 17 (the owner, 1 November 2026: teens with stricter settings and a parent's supervision,
// rather than 17 and over only). Under 13 nobody may join, and what they typed is not kept.
//
// Built to what Minnesota's HF 4138 asks of accounts for under 16s from July 2027, the owner's first market, and applied
// to everyone under 17: a parent agrees before the account can do anything; the strongest privacy settings, which stay
// on; no videos playing by themselves, no endless scrolling, nothing sent to their phone; a parent can see the time
// spent, and limit it by the day, by the week and by the hour. A parent never sees their messages. What the law asks is
// for a lawyer to confirm: this is the app's reading of it (docs/features/teens.md).
//
// Only the month and year of birth are kept: nothing needs the day. So in their birth month someone is taken to be the
// younger age, whichever way the day falls. A parent's agreement is an adult's account confirming it with a code the
// teen gave them: it shows that an adult agreed, not that they are the parent.
import { randomInt } from "node:crypto";

import { deleteAccount } from "@/lib/accounts/deletion";
import { db } from "@/lib/db";
import { LimitError, take } from "@/lib/moderation/limits";
import { notify } from "@/lib/notifications";
import { inQuietHours } from "@/lib/notifications/quiet";

/** The youngest who may join; the age from which an account is no longer a teen's; the youngest who may supervise. */
export const JOIN_FROM = 13;
export const TEEN_UNTIL = 17;
export const PARENT_FROM = 18;

const DAY = 86_400_000;
/** How long a code to give a parent lasts. */
const CODE_DAYS = 7;
/** How long an account that no parent ever agreed for is kept. */
const WAIT_DAYS = 30;
/** How long the time spent is kept: the seven days it is shown for, and the one being counted. */
const KEEP_DAYS = 8;
/** The time spent is counted by the clock of the first area, until a parent's limits name another. */
const FIRST_ZONE = "America/Chicago";

export const DAILY_CHOICES = [30, 60, 90, 120, 180, 240] as const;
export const WEEKLY_CHOICES = [120, 240, 420, 600, 840, 1260] as const;

/** A sentence the person can act on. */
export class SupervisionError extends Error {}

export type Born = { year: number; month: number };

/** Their age, in the years they have certainly reached. */
export function ageOn(born: Born, now = new Date()): number {
  const years = now.getUTCFullYear() - born.year;
  return now.getUTCMonth() + 1 > born.month ? years : years - 1;
}

/** A month and year as typed, if they could be someone's. */
export function bornFrom(month: unknown, year: unknown, now = new Date()): Born | null {
  const asked = { month: Number(month), year: Number(year) };
  if (!Number.isInteger(asked.month) || asked.month < 1 || asked.month > 12) return null;
  if (!Number.isInteger(asked.year) || asked.year > now.getUTCFullYear() || asked.year < now.getUTCFullYear() - 120) return null;
  return asked;
}

export function joiningAs(born: Born, now = new Date()): "too-young" | "teen" | "adult" {
  const age = ageOn(born, now);
  return age < JOIN_FROM ? "too-young" : age < TEEN_UNTIL ? "teen" : "adult";
}

/** What stays as it is on a teen's account, whatever is sent. */
export const TEEN_PINNED = {
  showPlace: false,
  searchable: false,
  showFollows: false,
  readReceipts: false,
  showActive: false,
  repliesFrom: "FOLLOWING",
  mentionsFrom: "FOLLOWING",
  footageFrom: "NOBODY",
  allowCopies: false,
  coverSensitive: true,
  messagesFrom: "FOLLOWING",
  placeDelayMinutes: 180,
} as const;

const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from({ length: 8 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
const cleanCode = (typed: string) => typed.toUpperCase().replace(/[^A-Z0-9]/g, "");
/** A code as it is shown: ABCD-EFGH. */
export const shownCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

/** What is saved as someone joins, for the age they gave. */
export function joiningData(born: Born, now = new Date()) {
  const birth = { birthYear: born.year, birthMonth: born.month };
  if (joiningAs(born, now) !== "teen") return birth;
  return { ...birth, ...TEEN_PINNED, teen: true, awaitingParent: true, supervision: { create: { code: newCode(), codeAt: now } } };
}

/** Whatever a teen's settings were to be saved as, what stays on stays on. */
export async function keptOn<T extends object>(userId: string, data: T): Promise<T> {
  const me = await db.user.findUnique({ where: { id: userId }, select: { teen: true } });
  return me?.teen ? { ...data, ...TEEN_PINNED } : data;
}

export async function isTeen(userId: string): Promise<boolean> {
  return Boolean((await db.user.findUnique({ where: { id: userId }, select: { teen: true } }))?.teen);
}

/** The code a teen gives their parent, renewed once it has run out. None if a parent has already agreed. */
export async function parentCodeFor(teenId: string, now = new Date()): Promise<string | null> {
  const row = await db.supervision.findUnique({ where: { teenId }, select: { code: true, codeAt: true, parentId: true } });
  if (row?.parentId) return null;
  if (row?.code && row.codeAt && now.getTime() - row.codeAt.getTime() < CODE_DAYS * DAY) return row.code;
  const code = newCode();
  await db.supervision.upsert({ where: { teenId }, create: { teenId, code, codeAt: now }, update: { code, codeAt: now } });
  return code;
}

/** An adult agrees for the teen whose code this is. The account opens at once. */
export async function agreeAsParent(parentId: string, typed: string, now = new Date()): Promise<string> {
  try {
    take("settings", parentId);
  } catch (error) {
    if (error instanceof LimitError) throw new SupervisionError(error.message);
    throw error;
  }
  const parent = await db.user.findUnique({ where: { id: parentId }, select: { teen: true, birthYear: true, birthMonth: true } });
  if (!parent || parent.teen || parent.birthYear === null || parent.birthMonth === null || ageOn({ year: parent.birthYear, month: parent.birthMonth }, now) < PARENT_FROM) {
    throw new SupervisionError(`Only someone of ${PARENT_FROM} or over can agree for a teen.`);
  }
  const found = await db.supervision.findUnique({ where: { code: cleanCode(typed) }, select: { teenId: true, codeAt: true, teen: { select: { username: true } } } });
  if (!found?.codeAt || now.getTime() - found.codeAt.getTime() >= CODE_DAYS * DAY) throw new SupervisionError(`That code is not right, or is more than ${CODE_DAYS} days old. Ask for a new one.`);
  if (found.teenId === parentId) throw new SupervisionError("That code is your own.");
  await db.$transaction([
    db.supervision.update({ where: { teenId: found.teenId }, data: { parentId, code: null, codeAt: null, consentedAt: now } }),
    db.user.update({ where: { id: found.teenId }, data: { awaitingParent: false } }),
  ]);
  await notify({ userId: found.teenId, kind: "ACCOUNT", detail: "A parent agreed: your account is ready" });
  return found.teen.username ?? "";
}

/** A parent stops: the account can do nothing again until an adult agrees for it. */
export async function endSupervision(parentId: string, teenId: string, now = new Date()): Promise<void> {
  const done = await db.supervision.updateMany({ where: { teenId, parentId }, data: { parentId: null, code: newCode(), codeAt: now } });
  if (!done.count) throw new SupervisionError("You do not supervise that account.");
  await db.user.update({ where: { id: teenId }, data: { awaitingParent: true } });
}

function dayIn(zone: string | null, when: Date): string {
  const format = (timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(when);
  try {
    return format(zone || FIRST_ZONE);
  } catch {
    return format("UTC");
  }
}

type Limits = { dailyMinutes: number | null; weeklyMinutes: number | null; allowedFrom: number | null; allowedTo: number | null; zone: string | null };
const LIMITS = { dailyMinutes: true, weeklyMinutes: true, allowedFrom: true, allowedTo: true, zone: true } as const;

/** Why the app is closed to them now, if it is. (Hours first: a limit reached says nothing about tomorrow.) */
export function stopFor(limits: Limits, spent: { today: number; week: number }, now = new Date()): "hours" | "day" | "week" | null {
  if (limits.allowedFrom !== null && limits.allowedTo !== null && inQuietHours({ quietFrom: limits.allowedTo, quietTo: limits.allowedFrom, quietZone: limits.zone }, now)) return "hours";
  if (limits.dailyMinutes !== null && spent.today >= limits.dailyMinutes) return "day";
  if (limits.weeklyMinutes !== null && spent.week >= limits.weeklyMinutes) return "week";
  return null;
}

/** Their minutes today, in the last seven days, and day by day (today first). */
export async function timeSpent(userId: string, zone: string | null, now = new Date()) {
  const days = Array.from({ length: 7 }, (_, back) => dayIn(zone, new Date(now.getTime() - back * DAY)));
  const rows = await db.teenTime.findMany({ where: { userId, day: { in: days } }, select: { day: true, minutes: true } });
  const minutes = (day: string) => rows.find((row) => row.day === day)?.minutes ?? 0;
  return { today: minutes(days[0]), week: rows.reduce((sum, row) => sum + row.minutes, 0), days: days.map((day) => ({ day, minutes: minutes(day) })) };
}

/** Why they are stopped now, if they are: nothing is counted. */
export async function standingOf(userId: string, now = new Date()) {
  const limits = await db.supervision.findUnique({ where: { teenId: userId }, select: LIMITS });
  return limits ? stopFor(limits, await timeSpent(userId, limits.zone, now), now) : null;
}

/** A minute in the app, once however many windows are open; then why they are stopped now, if they are. */
export async function countMinute(userId: string, now = new Date()) {
  const limits = await db.supervision.findUnique({ where: { teenId: userId }, select: LIMITS });
  if (!limits) return null;
  const day = dayIn(limits.zone, now);
  const last = await db.teenTime.findUnique({ where: { userId_day: { userId, day } }, select: { updatedAt: true } });
  if (!last || now.getTime() - last.updatedAt.getTime() >= 50_000) {
    await db.teenTime.upsert({ where: { userId_day: { userId, day } }, create: { userId, day, minutes: 1, updatedAt: now }, update: { minutes: { increment: 1 }, updatedAt: now } });
  }
  return stopFor(limits, await timeSpent(userId, limits.zone, now), now);
}

/** The teens someone supervises, with today's time and their limits. */
export async function teensOf(parentId: string, now = new Date()) {
  const rows = await db.supervision.findMany({ where: { parentId }, orderBy: { consentedAt: "asc" }, select: { ...LIMITS, teenId: true, teen: { select: { username: true, displayName: true, avatarId: true } } } });
  return Promise.all(rows.map(async (row) => ({ ...row, spent: await timeSpent(row.teenId, row.zone, now) })));
}

/** One teen, for the parent who supervises them. */
export async function teenFor(parentId: string, username: string, now = new Date()) {
  const row = await db.supervision.findFirst({ where: { parentId, teen: { username } }, select: { ...LIMITS, teenId: true, consentedAt: true, teen: { select: { username: true, displayName: true, avatarId: true } } } });
  return row ? { ...row, spent: await timeSpent(row.teenId, row.zone, now) } : null;
}

/** A teen's own view of it: who supervises them, and their limits. */
export function supervisionOf(teenId: string) {
  return db.supervision.findUnique({ where: { teenId }, select: { ...LIMITS, parent: { select: { username: true, displayName: true } } } });
}

const among = <T extends number>(value: number | null, choices: readonly T[]) => (value !== null && (choices as readonly number[]).includes(value) ? value : null);
const hourOf = (value: number | null) => (value !== null && Number.isInteger(value) && value >= 0 && value <= 23 ? value : null);

/** A parent sets the limits. Hours need both ends; anything else not on offer means no limit. */
export async function setTeenLimits(parentId: string, teenId: string, asked: { daily: number | null; weekly: number | null; from: number | null; to: number | null; zone: string | null }): Promise<void> {
  const from = hourOf(asked.from);
  const to = hourOf(asked.to);
  const both = from !== null && to !== null && from !== to;
  const done = await db.supervision.updateMany({
    where: { teenId, parentId },
    data: { dailyMinutes: among(asked.daily, DAILY_CHOICES), weeklyMinutes: among(asked.weekly, WEEKLY_CHOICES), allowedFrom: both ? from : null, allowedTo: both ? to : null, zone: asked.zone?.slice(0, 64) || null },
  });
  if (!done.count) throw new SupervisionError("You do not supervise that account.");
}

/**
 * Once an hour: someone who has turned 17 is told, and is on their own; an account no parent agreed for in WAIT_DAYS goes
 * (one a parent once agreed for stays, closed, until another does); and old time spent goes.
 */
export async function tidyTeens(now = new Date()): Promise<void> {
  const teens = await db.user.findMany({ where: { teen: true }, select: { id: true, birthYear: true, birthMonth: true } });
  const grown = teens.flatMap((one) => (one.birthYear !== null && one.birthMonth !== null && ageOn({ year: one.birthYear, month: one.birthMonth }, now) >= TEEN_UNTIL ? [one.id] : []));
  if (grown.length) {
    await db.$transaction([
      db.supervision.deleteMany({ where: { teenId: { in: grown } } }),
      db.teenTime.deleteMany({ where: { userId: { in: grown } } }),
      db.user.updateMany({ where: { id: { in: grown } }, data: { teen: false, awaitingParent: false } }),
    ]);
    for (const userId of grown) await notify({ userId, kind: "ACCOUNT", detail: `You are ${TEEN_UNTIL}: your account is your own, and your settings are yours to change` });
  }
  const unclaimed = await db.user.findMany({ where: { awaitingParent: true, supervision: { consentedAt: null, createdAt: { lt: new Date(now.getTime() - WAIT_DAYS * DAY) } } }, select: { id: true } });
  for (const one of unclaimed) await deleteAccount(one.id);
  const oldest = dayIn(null, new Date(now.getTime() - KEEP_DAYS * DAY));
  await db.teenTime.deleteMany({ where: { day: { lt: oldest } } });
}
