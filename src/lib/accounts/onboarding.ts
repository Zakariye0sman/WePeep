// Setting up after joining (the owner, 5 November 2026: "onboarding trimmed to name, place and topics"): three short
// steps, the first required (a username, a date of birth, and agreeing to the Terms), the rest skippable: your place, and
// the genres of short video to watch. Someone who leaves part-way through picks up where the steps begin again next time
// they sign in; whoever finishes or skips the rest is not asked again (User.onboardedAt). What the other steps were (a
// profile, staying safe, how labels work, whom to follow) is in Settings, on the Help page, and on Discover.
import { db } from "@/lib/db";

export const ONBOARDING_STEPS = [
  { key: "name", path: "/welcome", title: "Your name" },
  { key: "place", path: "/welcome/place", title: "Your place" },
  { key: "topics", path: "/welcome/topics", title: "What you watch" },
] as const;

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number]["key"];

const withNext = (path: string, next: string) => (next && next !== "/" ? `${path}?next=${encodeURIComponent(next)}` : path);

/** Where a step is, carrying on to `next` (where the person was going) at the end. */
export function stepHref(step: OnboardingStep, next: string): string {
  return withNext(ONBOARDING_STEPS.find((item) => item.key === step)!.path, next);
}

/** The step after this one, or the closing page after the last. */
export function afterStep(step: OnboardingStep, next: string): string {
  const index = ONBOARDING_STEPS.findIndex((item) => item.key === step);
  const following = ONBOARDING_STEPS[index + 1];
  return withNext(following ? following.path : "/welcome/done", next);
}

/** Marks setting up as done (the first time only). */
export async function finishOnboarding(userId: string): Promise<void> {
  await db.user.updateMany({ where: { id: userId, onboardedAt: null }, data: { onboardedAt: new Date() } });
}
