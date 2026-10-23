// Setting up, step 3: the genres of short video to watch (the owner, 22 October 2026; each with its emoji, tapped
// like Reddit's or X's; lib/clips/genres.ts). Each is then a feed of its own in the clips, a swipe to the side from the next;
// they can be changed in Settings. Optional.
import type { Metadata } from "next";

import { saveTopicsAction } from "@/app/welcome/actions";
import { settingUp } from "@/app/welcome/guard";
import { SkipLinks, StepHeader } from "@/components/accounts/onboarding";
import { GenreChoices } from "@/components/accounts/genre-choices";
import { genresOf } from "@/lib/accounts/interests";

export const metadata: Metadata = { title: "What you watch" };

export default async function WelcomeTopicsPage({ searchParams }: PageProps<"/welcome/topics">) {
  const { userId, next } = await settingUp((await searchParams).next);
  const chosen = await genresOf(userId);

  return (
    <section className="rise-in max-w-md" aria-labelledby="topics-title">
      <StepHeader step="topics" />
      <h1 id="topics-title" className="headline text-3xl">What do you want to watch?</h1>
      <form action={saveTopicsAction} className="mt-5">
        <input type="hidden" name="next" value={next} />
        <GenreChoices chosen={chosen} legend="Pick as many as you like" />
        <p className="hint mt-3">Each is a feed of its own in the clips: swipe to the side to go from one to the next.</p>
        <button type="submit" className="button button-primary mt-6 w-full">Continue</button>
      </form>
      <SkipLinks step="topics" next={next} />
    </section>
  );
}
