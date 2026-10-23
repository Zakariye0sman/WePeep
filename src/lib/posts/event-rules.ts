// What an event may be (lib/posts/events.ts has the rest): shared by the editor in the browser and the site, so nothing here
// reaches the database.
import { z } from "zod";

/** How far ahead an event may be, how long it may last, and how long its "where" may be said in. */
export const EVENT_AHEAD_DAYS = 366;
export const EVENT_LONGEST_DAYS = 7;
export const EVENT_PLACE_MAX = 120;

export const eventInput = z
  .object({
    startsAt: z.coerce.date({ error: "Say when it starts." }),
    endsAt: z.coerce.date({ error: "Say when it ends, or leave it empty." }).optional(),
    place: z.string().trim().min(1, "Say where it is.").max(EVENT_PLACE_MAX, `Say where it is in ${EVENT_PLACE_MAX} characters.`),
  })
  .superRefine((event, context) => {
    const problem = (message: string) => context.addIssue({ code: "custom", path: ["event"], message });
    if (Number.isNaN(event.startsAt.getTime())) return problem("Say when it starts.");
    if (event.startsAt.getTime() < Date.now() - 5 * 60_000) problem("That time has passed: an event is announced before it happens.");
    if (event.startsAt.getTime() > Date.now() + EVENT_AHEAD_DAYS * 86_400_000) problem("That is more than a year away.");
    if (event.endsAt && event.endsAt.getTime() <= event.startsAt.getTime()) problem("It ends before it starts.");
    if (event.endsAt && event.endsAt.getTime() - event.startsAt.getTime() > EVENT_LONGEST_DAYS * 86_400_000) problem("An event lasts a week at most.");
  });
export type EventInput = z.infer<typeof eventInput>;

/** An event as it is shown: how many are going and interested, the reader's own answer, and whether it is over. */
export type EventView = { id: string; startsAt: string; endsAt: string | null; place: string; going: number; interested: number; mine: "going" | "interested" | null; over: boolean };

/** When, in the reader's own words and time: "Thu 23 Oct, 19:00 – 21:00". */
export function whenWords(startsAt: string | Date, endsAt: string | Date | null, locale?: string): string {
  const start = new Date(startsAt);
  const day = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short" });
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });
  if (!endsAt) return `${day.format(start)}, ${time.format(start)}`;
  const end = new Date(endsAt);
  return start.toDateString() === end.toDateString() ? `${day.format(start)}, ${time.format(start)} – ${time.format(end)}` : `${day.format(start)}, ${time.format(start)} – ${day.format(end)}, ${time.format(end)}`;
}
