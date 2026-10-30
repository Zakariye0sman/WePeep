// Setting up: staying safe (the owner's spec, 29 October 2026: "In settings, give Safety and source protection a prominent
// spot near the top, and guide new users through it during onboarding. Use plain language, especially for safety
// settings, so reporters understand exactly what each option protects"). What Prosophic does without being asked, and
// the two choices worth making now. Everything here is also in Settings.
import type { Metadata } from "next";

import { saveSafetyAction } from "@/app/welcome/actions";
import { settingUp } from "@/app/welcome/guard";
import { SkipLinks, StepHeader } from "@/components/accounts/onboarding";
import { CalmToggle } from "@/components/settings/calm";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Staying safe" };

export default async function WelcomeSafetyPage({ searchParams }: PageProps<"/welcome/safety">) {
  const { userId, next } = await settingUp((await searchParams).next);
  const me = await db.user.findUnique({ where: { id: userId }, select: { coverSensitive: true, showPlace: true } });
  return (
    <section className="rise-in max-w-md" aria-labelledby="safety-title">
      <StepHeader step="safety" />
      <h1 id="safety-title" className="headline text-3xl">Staying safe</h1>
      <h2 className="mt-5 font-semibold">What Prosophic always does</h2>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm">
        <li>Takes the hidden details out of every picture and video before anyone sees it: where it was taken, and with which phone.</li>
        <li>Shows only the town or neighbourhood of a report. Its exact spot is shown only if you choose to, for that one report.</li>
        <li>Lets you blur faces in a picture or a video before you post it.</li>
        <li>Never shows who looked at your reports.</li>
      </ul>
      <form action={saveSafetyAction} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={next} />
        <label className="flex items-start gap-3">
          <input type="checkbox" name="coverSensitive" defaultChecked={me?.coverSensitive ?? true} className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" />
          <span>Cover pictures of injury, violence or death <span className="block text-sm text-ink-soft">Each stays blurred until you choose to see it.</span></span>
        </label>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="showPlace" defaultChecked={me?.showPlace ?? false} className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" />
          <span>Show my place on my profile <span className="block text-sm text-ink-soft">Leave it off if people could find you by it.</span></span>
        </label>
        <div className="rounded-lg border border-rule p-3">
          <CalmToggle />
        </div>
        <p className="hint">Never put yourself in danger for a report. If something is happening near you, report it from where you are safe.</p>
        <button type="submit" className="button button-primary w-full">Continue</button>
      </form>
      <SkipLinks step="safety" next={next} />
    </section>
  );
}
