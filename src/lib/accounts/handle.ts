// Changing one's username, the @handle (the owner, 13 November 2026: "changing your @handle (with limits)", as X,
// Instagram and TikTok allow). On a news site a handle is what readers learn to trust, so it changes with guards:
//   - once every HANDLE_EVERY_DAYS at most;
//   - the old handle is kept from everyone else for HANDLE_HELD_DAYS, and links to it lead to the new one meanwhile
//     (app/u/[username]: `handleNow`), so that nobody takes it up to pass themselves off;
//   - "About this account" says how often it changed, and when last (lib/accounts/about.ts).
// The same rules as joining for what a handle may be (lib/accounts/usernames.ts).
import { db } from "@/lib/db";
import { usernameSchema } from "@/lib/accounts/usernames";

export const HANDLE_EVERY_DAYS = 30;
export const HANDLE_HELD_DAYS = 30;
const DAY = 86_400_000;

export class HandleError extends Error {}

/** Changes a person's handle; gives back the new one. */
export async function changeHandle(userId: string, wanted: string, now = new Date()): Promise<string> {
  const parsed = usernameSchema.safeParse(wanted);
  if (!parsed.success) throw new HandleError(parsed.error.issues[0]?.message ?? "That username is not available.");
  const name = parsed.data;
  const me = await db.user.findUnique({ where: { id: userId }, select: { username: true, handleChangedAt: true } });
  if (!me?.username) throw new HandleError("Choose your username when you join first.");
  if (me.username === name) throw new HandleError("That is your username already.");
  if (me.handleChangedAt && now.getTime() - me.handleChangedAt.getTime() < HANDLE_EVERY_DAYS * DAY) {
    const next = new Date(me.handleChangedAt.getTime() + HANDLE_EVERY_DAYS * DAY);
    throw new HandleError(`Your username can change again from ${next.toISOString().slice(0, 10)}: once every ${HANDLE_EVERY_DAYS} days.`);
  }
  const taken = await db.user.count({ where: { username: name } });
  // (one someone else gave up lately is kept from everyone but them)
  const held = await db.handleChange.count({ where: { oldName: name, userId: { not: userId }, changedAt: { gte: new Date(now.getTime() - HANDLE_HELD_DAYS * DAY) } } });
  if (taken || held) throw new HandleError("That username is taken.");
  await db.$transaction([
    db.handleChange.create({ data: { userId, oldName: me.username, newName: name, changedAt: now } }),
    db.user.update({ where: { id: userId }, data: { username: name, handleChanges: { increment: 1 }, handleChangedAt: now } }),
  ]);
  return name;
}

/** Where an old handle leads now: the handle of whoever gave it up in the last HANDLE_HELD_DAYS, or null. */
export async function handleNow(oldName: string, now = new Date()): Promise<string | null> {
  const change = await db.handleChange.findFirst({
    where: { oldName: oldName.toLowerCase(), changedAt: { gte: new Date(now.getTime() - HANDLE_HELD_DAYS * DAY) } },
    orderBy: { changedAt: "desc" },
    select: { user: { select: { username: true } } },
  });
  return change?.user.username ?? null;
}
