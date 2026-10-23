// What a poll may be (lib/posts/polls.ts has the rest): shared by the editor in the browser and the site, so nothing here
// reaches the database.
import { z } from "zod";

export const POLL_OPTIONS_MIN = 2;
export const POLL_OPTIONS_MAX = 4;
export const POLL_OPTION_MAX = 60;
/** How long a poll may stay open, in days. */
export const POLL_DAYS = [1, 3, 7] as const;

export const pollInput = z.object({
  options: z
    .array(z.string().trim().min(1, "Write each answer, or take it out.").max(POLL_OPTION_MAX, `Keep each answer to ${POLL_OPTION_MAX} characters.`))
    .min(POLL_OPTIONS_MIN, `A poll needs at least ${POLL_OPTIONS_MIN} answers.`)
    .max(POLL_OPTIONS_MAX, `A poll has ${POLL_OPTIONS_MAX} answers at most.`)
    .refine((options) => new Set(options.map((option) => option.toLowerCase())).size === options.length, "Two answers are the same."),
  days: z.union([z.literal(1), z.literal(3), z.literal(7)]),
});
export type PollInput = z.infer<typeof pollInput>;

/** A poll as it is shown: its answers with how many chose each, whether it is still open, and the person's own answer. */
export type PollView = { id: string; closesAt: string; open: boolean; total: number; options: { id: string; text: string; votes: number }[]; mine: string | null };

/** When a poll opened now for `days` closes. */
export const closesAfter = (days: number, now = new Date()) => new Date(now.getTime() + days * 86_400_000);

/** How long a poll has left, in words: "2 days left", "5 hours left", "Final results". */
export function timeLeft(closesAt: Date | string, now = new Date()): string {
  const left = new Date(closesAt).getTime() - now.getTime();
  if (left <= 0) return "Final results";
  const hours = Math.floor(left / 3_600_000);
  if (hours >= 24) {
    // (to the nearest day: a poll opened for three days says "3 days left", not "2 days left", a moment after)
    const days = Math.round(hours / 24);
    return `${days} ${days === 1 ? "day" : "days"} left`;
  }
  if (hours >= 1) return `${hours} ${hours === 1 ? "hour" : "hours"} left`;
  const minutes = Math.max(1, Math.floor(left / 60_000));
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"} left`;
}
