// Setting up, step 3: the news topics to see first (each with its emoji, tapped like Reddit's or X's). The News page
// then shows them right after its front page; they can be changed in Settings. Optional.
import type { Metadata } from "next";

import { saveTopicsAction } from "@/app/welcome/actions";
import { settingUp } from "@/app/welcome/guard";
import { SkipLinks, StepHeader } from "@/components/onboarding";
import { TopicChoices } from "@/components/topic-choices";
import { newsTopicsOf } from "@/lib/interests";

export const metadata: Metadata = { title: "Your topics" };

export default async function WelcomeTopicsPage({ searchParams }: PageProps<"/welcome/topics">) {
  const { userId, next } = await settingUp((await searchParams).next);
  const chosen = await newsTopicsOf(userId);

  return (
    <section className="rise-in max-w-md" aria-labelledby="topics-title">
      <StepHeader step="topics" />
      <h1 id="topics-title" className="headline text-3xl">What news do you follow?</h1>
      <form action={saveTopicsAction} className="mt-5">
        <input type="hidden" name="next" value={next} />
        <TopicChoices chosen={chosen} legend="Pick as many as you like" />
        <p className="hint mt-3">The News page shows these first.</p>
        <button type="submit" className="button button-primary mt-6 w-full">Continue</button>
      </form>
      <SkipLinks step="topics" next={next} />
    </section>
  );
}
