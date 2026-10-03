// Setting up, step 3: what makes Prosophic different, in a minute's reading. The full account is /how-it-works.
import type { Metadata } from "next";
import Link from "next/link";

import { settingUp } from "@/app/welcome/guard";
import { StatusBadge } from "@/components/badge";
import { SkipLinks, StepHeader } from "@/components/onboarding";
import { BADGE_MEANINGS } from "@/lib/claims/meaning";
import { afterStep } from "@/lib/onboarding";

export const metadata: Metadata = { title: "How Prosophic works" };

const POINTS = [
  {
    title: "A post is made of claims",
    body: "When you post, you mark which of your sentences are claims of fact and attach evidence to each: a document, footage, an official record, a news article, data. Opinions stay opinions; nobody badges them.",
  },
  {
    title: "Every claim shows its evidence",
    body: "Anyone can add evidence for a claim or against it, and the claim's badge follows what is attached. Ten links that lead back to one place count as one source.",
  },
  {
    title: "Reach is earned by evidence",
    body: "Likes and shares never decide what is shown. Better-evidenced posts rise; a new report with nothing attached yet still appears, lower. Nothing is hidden for the view it takes.",
  },
  {
    title: "The AI shows its work",
    body: "An AI checks claims against their evidence and shows its sources, reasoning and confidence in a Breakdown under the claim. It can lower a badge when the evidence does not hold up, and never raise one.",
  },
  {
    title: "Disagree with evidence",
    body: "If a claim is wrong, challenge it with counter-evidence rather than reporting the post. The claim becomes Disputed and everyone sees both sides.",
  },
];

export default async function WelcomeHowPage({ searchParams }: PageProps<"/welcome/how">) {
  const { next } = await settingUp((await searchParams).next);
  return (
    <section className="rise-in max-w-xl" aria-labelledby="how-title">
      <StepHeader step="how" />
      <h1 id="how-title" className="headline text-3xl">How Prosophic works</h1>
      <p className="mt-2 text-ink-soft">Prosophic is for reporting what happens and arguing about it with evidence. Five things make it different.</p>

      <ol className="mt-6 space-y-5">
        {POINTS.map((point, index) => (
          <li key={point.title} className="rise-in flex gap-4" style={{ animationDelay: `${0.12 + index * 0.09}s` }}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand font-semibold text-on-brand" aria-hidden="true">{index + 1}</span>
            <div>
              <h2 className="font-semibold">{point.title}</h2>
              <p className="mt-1 text-ink-soft">{point.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <h2 className="mt-8 font-semibold">The five badges a claim can carry</h2>
      <ul className="mt-3 space-y-2">
        {BADGE_MEANINGS.map(({ status, when }) => (
          <li key={status} className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
            <span className="sm:w-48 sm:shrink-0"><StatusBadge status={status} /></span>
            <span className="text-sm">{when}</span>
          </li>
        ))}
      </ul>
      <p className="hint mt-4">
        The whole explanation, with how ranking is worked out: <Link href="/how-it-works" target="_blank" className="link">How it works</Link>
      </p>

      <Link href={afterStep("how", next)} className="button button-primary mt-6 w-full">Next</Link>
      <SkipLinks step="how" next={next} skipStep={false} />
    </section>
  );
}
