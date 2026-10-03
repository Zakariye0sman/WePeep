// Setting up, step 4: how the site protects people who report, what is still up to them, and who may message them.
import type { Metadata } from "next";
import Link from "next/link";

import { saveSafetyAction } from "@/app/welcome/actions";
import { settingUp } from "@/app/welcome/guard";
import { SkipLinks, StepHeader } from "@/components/onboarding";
import { db } from "@/lib/db";
import { MESSAGES_FROM, MESSAGES_FROM_LABEL } from "@/lib/messages";

export const metadata: Metadata = { title: "Staying safe" };

const DONE_FOR_YOU = [
  "Your email address signs you in and is never shown to anyone.",
  "Location, time and device details are removed from every photo, video and document before it is published.",
  "You can blur faces in a photo or a video before it is published.",
  "A post names only a town or neighbourhood, unless you choose to share an exact position for that post.",
];

const UP_TO_YOU = [
  "Reporting under a pseudonym is allowed: your username does not have to be your name.",
  "A picture can give away more than its hidden details: a street sign, a reflection, a voice. Look before you post.",
  "Think about the people in your footage as well as yourself.",
];

export default async function WelcomeSafetyPage({ searchParams }: PageProps<"/welcome/safety">) {
  const { userId, next } = await settingUp((await searchParams).next);
  const me = await db.user.findUnique({ where: { id: userId }, select: { messagesFrom: true } });

  return (
    <section className="rise-in max-w-xl" aria-labelledby="safety-title">
      <StepHeader step="safety" />
      <h1 id="safety-title" className="headline text-3xl">Staying safe</h1>
      <p className="mt-2 text-ink-soft">People report here on things that matter where they live. Some of that can be risky, so the site does what it can, and the rest is in your hands.</p>

      <h2 className="mt-6 font-semibold">Done for you</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {DONE_FOR_YOU.map((point) => <li key={point}>{point}</li>)}
      </ul>
      <h2 className="mt-5 font-semibold">Up to you</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {UP_TO_YOU.map((point) => <li key={point}>{point}</li>)}
      </ul>

      <form action={saveSafetyAction} className="mt-6">
        <input type="hidden" name="next" value={next} />
        <fieldset className="card p-4">
          <legend className="label px-1">Who can send you private messages?</legend>
          <div className="mt-1 space-y-2">
            {MESSAGES_FROM.map((value) => (
              <label key={value} className="flex items-center gap-3">
                <input type="radio" name="messagesFrom" value={value} defaultChecked={(me?.messagesFrom ?? "EVERYONE") === value} className="h-5 w-5 accent-[var(--brand)]" />
                {MESSAGES_FROM_LABEL[value]}
              </label>
            ))}
          </div>
          <p className="hint mt-2">Someone you have written to can always answer you, and you can block anyone. You can change this on the Messages page.</p>
        </fieldset>
        <button type="submit" className="button button-primary mt-5 w-full">Continue</button>
      </form>
      <p className="hint mt-4 text-center">
        More in the <Link href="/privacy" target="_blank" className="link">Privacy Policy</Link> and <Link href="/how-it-works#reporting" target="_blank" className="link">How it works</Link>.
      </p>
      <SkipLinks step="safety" next={next} />
    </section>
  );
}
