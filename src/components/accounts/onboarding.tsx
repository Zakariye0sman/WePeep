// The frame of each setting-up step: where you are in the five steps, and the ways to skip ahead.
import Link from "next/link";

import { skipRestAction } from "@/app/welcome/actions";
import { Logo } from "@/components/shell/logo";
import { ONBOARDING_STEPS, afterStep, type OnboardingStep } from "@/lib/accounts/onboarding";

export function StepHeader({ step }: { step: OnboardingStep }) {
  const index = ONBOARDING_STEPS.findIndex((item) => item.key === step);
  return (
    <div className="mb-6">
      <Link href="/" aria-label="WePeop, home" className="mb-6 inline-block"><Logo className="h-9 w-auto" /></Link>
      <p className="kicker">
        Step {index + 1} of {ONBOARDING_STEPS.length}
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
