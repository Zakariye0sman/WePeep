// Setting up: how labels work (the owner's spec, 29 October 2026: onboarding with "How verification works"). The four
// labels, what they mean, and that popularity never changes one (lib/posts/labels.ts; the whole of it on /how-it-works).
import type { Metadata } from "next";
import Link from "next/link";

import { readLabelsAction } from "@/app/welcome/actions";
import { settingUp } from "@/app/welcome/guard";
import { SkipLinks, StepHeader } from "@/components/accounts/onboarding";
import { StatusLabel } from "@/components/posts/status-label";
import { STATUS_MEANING } from "@/lib/posts/labels";

export const metadata: Metadata = { title: "How labels work" };

export default async function WelcomeLabelsPage({ searchParams }: PageProps<"/welcome/labels">) {
  const { next } = await settingUp((await searchParams).next);
  return (
    <section className="rise-in max-w-md" aria-labelledby="labels-title">
      <StepHeader step="labels" />
      <h1 id="labels-title" className="headline text-3xl">Every report has a label</h1>
      <ul className="mt-5 space-y-3">
        {(["VERIFIED", "UNVERIFIED", "DISPUTED", "FALSE"] as const).map((status) => (
          <li key={status}>
            <StatusLabel status={status} />
            <p className="mt-1 text-sm">{STATUS_MEANING[status]}</p>
          </li>
        ))}
      </ul>
      <p className="mt-5"><strong>Likes never change a label.</strong> A report with a million likes and nothing behind it still says Unverified.</p>
      <p className="mt-3 text-sm">If you were there, say &ldquo;I saw this too&rdquo;: it shows how well supported a report is. Share something unconfirmed and you will be asked first.</p>
      <p className="mt-3 text-sm"><Link href="/how-it-works#labels" className="link">More on how labels work</Link></p>
      <form action={readLabelsAction} className="mt-6">
        <input type="hidden" name="next" value={next} />
        <button type="submit" className="button button-primary w-full">Continue</button>
      </form>
      <SkipLinks step="labels" next={next} />
    </section>
  );
}
