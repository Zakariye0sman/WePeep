// The frame of each setting-up step: where you are in the steps, and the ways to skip ahead. Peeper walks people
// through them, one short line a step (the owner, 12 November 2026: "Onboarding: Peeper walks people through Report,
// Confirm and Know, with one short line per screen"; its eyes follow a finger or the pointer).
import Link from "next/link";

import { skipRestAction } from "@/app/welcome/actions";
import { Peeper } from "@/components/peeper/peeper";
import { Logo } from "@/components/shell/logo";
import { ONBOARDING_STEPS, afterStep, type OnboardingStep } from "@/lib/accounts/onboarding";
import { serverT } from "@/lib/site/i18n-server";

/** What WePeep is for, a step at a time: Report, Confirm, Know (the word before the colon is shown bold). */
const STEP_LINES: Record<OnboardingStep, string> = {
  name: "Report: say what you saw, where you saw it.",
  place: "Confirm: back up what people near you report, with what you saw.",
  topics: "Know: see what is true near you, by its evidence.",
};

export async function StepHeader({ step }: { step: OnboardingStep }) {
  const t = await serverT();
  const index = ONBOARDING_STEPS.findIndex((item) => item.key === step);
  const said = t(STEP_LINES[step]);
  const colon = said.indexOf(": ");
  return (
    <div className="mb-6">
      <Link href="/" aria-label="WePeep, home" className="mb-6 inline-block"><Logo className="h-9 w-auto" /></Link>
      <div className="mb-4 flex items-center gap-4" data-step-peeper>
        <Peeper size={96} peek follow playful />
        <p className="min-w-0">
          <span className="block font-semibold text-ink">{colon > 0 ? said.slice(0, colon) : said}</span>
          {colon > 0 ? <span className="text-ink-soft">{said.slice(colon + 2)}</span> : null}
        </p>
      </div>
      <p className="kicker">
        {t("Step {step} of {steps}", { step: index + 1, steps: ONBOARDING_STEPS.length })}
      </p>
      <div className="mt-2 grid gap-1" style={{ gridTemplateColumns: `repeat(${ONBOARDING_STEPS.length}, minmax(0, 1fr))` }} aria-hidden="true">
        {ONBOARDING_STEPS.map((item, at) => (
          <span key={item.key} className="h-1.5 overflow-hidden rounded-full bg-rule">
            {at <= index ? <span className={`block h-full rounded-full bg-brand ${at === index ? "step-fill" : ""}`} /> : null}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * "Skip this step" (on to the next) and "Skip the rest of setup" (done; not asked again). The first is left out where
 * it would do what the step's own button does: a step with nothing to save, and the last step.
 */
export function SkipLinks({ step, next, skipStep = true }: { step: OnboardingStep; next: string; skipStep?: boolean }) {
  return (
    <div className="mt-6 flex flex-col items-center gap-3 text-sm">
      {skipStep ? <Link href={afterStep(step, next)} className="link">Skip this step</Link> : null}
      <form action={skipRestAction}>
        <input type="hidden" name="next" value={next} />
        <button type="submit" className="button button-small button-quiet text-ink-soft">Skip the rest of setup</button>
      </form>
    </div>
  );
}
