// Gatherings (the owner's list, 15 October 2026: "Events with RSVP"; called gatherings since 5 November 2026, so that
// "event" means one thing only: an event page, every report of something that happened, lib/events). A post of one's own may announce one: when, until when,
// and where. People say they are going, or interested, and can take it back; how many is shown, never who (to nobody,
// the person posting included). Whoever is going is reminded an hour before it starts. It can be put in a calendar
// (an .ics file), and a place's page shows what is coming up there. An event moves nothing in any feed.
import { db } from "@/lib/db";
import { take } from "@/lib/moderation/limits";
import type { EventView } from "@/lib/posts/event-rules";
import { notify } from "@/lib/notifications";

/** The background job that reminds whoever is going (lib/jobs/handlers.ts), run an hour before it starts. */
export const EVENT_REMINDER_JOB = "event:reminder";
export const REMIND_BEFORE_MS = 60 * 60_000;

/** A sentence the person can act on. */
export class EventError extends Error {}

/** An event, for the person looking (their own answer, if they gave one). Null: there is none, or its post is gone. */
export async function eventFor(eventId: string, viewerId: string | null | undefined, now = new Date()): Promise<EventView | null> {
  const event = await db.event.findUnique({ where: { id: eventId }, select: { id: true, startsAt: true, endsAt: true, place: true, post: { select: { removedAt: true } } } });
  if (!event || event.post.removedAt) return null;
  const [going, all, mine] = await Promise.all([
    db.eventAnswer.count({ where: { eventId, going: true } }),
    db.eventAnswer.count({ where: { eventId } }),
    viewerId ? db.eventAnswer.findUnique({ where: { eventId_userId: { eventId, userId: viewerId } }, select: { going: true } }) : null,
  ]);
  const over = (event.endsAt ?? new Date(event.startsAt.getTime() + 3 * 3_600_000)).getTime() < now.getTime();
  return { id: event.id, startsAt: event.startsAt.toISOString(), endsAt: event.endsAt?.toISOString() ?? null, place: event.place, going, interested: all - going, mine: mine ? (mine.going ? "going" : "interested") : null, over };
}

/** Says one is going, interested, or neither ("none" takes an answer back). Gives back the event as it now stands. */
export async function answerEvent(userId: string, eventId: string, answer: "going" | "interested" | "none"): Promise<EventView> {
  take("vote", userId);
  const event = await eventFor(eventId, userId);
  if (!event) throw new EventError("This gathering is no longer there.");
  if (event.over) throw new EventError("This gathering is over.");
  const author = await db.event.findUnique({ where: { id: eventId }, select: { post: { select: { authorId: true, anonymous: true } } } });
  // (not on an anonymous post: a refusal would say who wrote it, lib/posts/anonymous.ts)
  const blocked = author && !author.post.anonymous ? await db.block.count({ where: { OR: [{ blockerId: userId, blockedId: author.post.authorId }, { blockerId: author.post.authorId, blockedId: userId }] } }) : 0;
  if (blocked) throw new EventError("This gathering is not open to you.");
  const key = { eventId_userId: { eventId, userId } };
  if (answer === "none") await db.eventAnswer.deleteMany({ where: { eventId, userId } });
  else await db.eventAnswer.upsert({ where: key, update: { going: answer === "going" }, create: { eventId, userId, going: answer === "going" } });
  return (await eventFor(eventId, userId))!;
}

/** An hour before: whoever is going is told (EVENT_SOON), each once. Gives back how many. */
export async function remindEvent(eventId: string, now = new Date()): Promise<number> {
  const event = await db.event.findUnique({ where: { id: eventId }, select: { startsAt: true, post: { select: { id: true, removedAt: true, headline: true, body: true } } } });
  if (!event || event.post.removedAt || event.startsAt.getTime() < now.getTime()) return 0;
  const going = await db.eventAnswer.findMany({ where: { eventId, going: true }, select: { userId: true } });
  let told = 0;
  for (const { userId } of going) {
    const already = await db.notification.count({ where: { userId, kind: "EVENT_SOON", postId: event.post.id } });
    if (!already && (await notify({ userId, kind: "EVENT_SOON", postId: event.post.id, detail: event.post.headline || event.post.body }))) told += 1;
  }
  return told;
}

/** The events coming up from a place, the soonest first. */
export async function upcomingIn(locationId: string, now = new Date(), limit = 5) {
  return db.event.findMany({
    where: { startsAt: { gt: new Date(now.getTime() - 3 * 3_600_000) }, post: { locationId, removedAt: null } },
    orderBy: { startsAt: "asc" },
    take: limit,
    select: { id: true, startsAt: true, endsAt: true, place: true, post: { select: { id: true, headline: true, body: true } } },
  });
}

const icsText = (text: string) => text.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");
const icsTime = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** The event as a calendar file (iCalendar), for a phone's or a computer's calendar. Null when it is not there. */
export async function icsFor(eventId: string, site: URL): Promise<string | null> {
  const event = await db.event.findUnique({ where: { id: eventId }, select: { id: true, startsAt: true, endsAt: true, place: true, createdAt: true, post: { select: { id: true, headline: true, body: true, removedAt: true } } } });
  if (!event || event.post.removedAt) return null;
  const title = event.post.headline || event.post.body.replace(/\s+/g, " ").slice(0, 80);
  const link = new URL(`/post/${event.post.id}`, site).toString();
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//WePeep//Gatherings//EN",
    "BEGIN:VEVENT",
    `UID:${event.id}@${site.host}`,
    `DTSTAMP:${icsTime(event.createdAt)}`,
    `DTSTART:${icsTime(event.startsAt)}`,
    `DTEND:${icsTime(event.endsAt ?? new Date(event.startsAt.getTime() + 3_600_000))}`,
    `SUMMARY:${icsText(title)}`,
    `LOCATION:${icsText(event.place)}`,
    `DESCRIPTION:${icsText(link)}`,
    `URL:${link}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
