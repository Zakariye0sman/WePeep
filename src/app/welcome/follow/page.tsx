// Setting up, step 5 (the last): follow topics, places and reporters, so the Following tab on Home has something in
// it. Only what is really on the site is offered.
import type { Metadata } from "next";

import { saveFollowsAction } from "@/app/welcome/actions";
import { settingUp } from "@/app/welcome/guard";
import { SkipLinks, StepHeader } from "@/components/onboarding";
import { suggestionsToFollow, type Suggestion } from "@/lib/onboarding";

export const metadata: Metadata = { title: "Follow" };

function Choices({ title, name, items }: { title: string; name: string; items: Suggestion[] }) {
  if (items.length === 0) return null;
  return (
    <fieldset className="mt-5">
      <legend className="font-semibold">{title}</legend>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.id}>
            <label className="flex h-full cursor-pointer items-start gap-3 rounded-lg border border-rule bg-raised p-3 has-[:checked]:border-brand has-[:checked]:bg-surface">
              <input type="checkbox" name={name} value={item.id} defaultChecked={item.following} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--brand)]" />
              <span className="min-w-0">
                <span className="block truncate font-medium">{item.name}</span>
                <span className="block text-sm text-ink-soft">{item.detail}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

export default async function WelcomeFollowPage({ searchParams }: PageProps<"/welcome/follow">) {
  const { userId, next } = await settingUp((await searchParams).next);
  const { topics, places, people } = await suggestionsToFollow(userId);
  const nothing = topics.length + places.length + people.length === 0;

  return (
    <section className="rise-in max-w-xl" aria-labelledby="follow-title">
      <StepHeader step="follow" />
      <h1 id="follow-title" className="headline text-3xl">Follow what you care about</h1>
      <p className="mt-2 text-ink-soft">The Following tab on Home shows everything from the topics, places and reporters you follow, newest first. The most active are listed here.</p>
      <form action={saveFollowsAction} className="mt-2">
        <input type="hidden" name="next" value={next} />
        {nothing ? (
          <p className="card mt-5 p-4 text-ink-soft">
            There is nothing to follow yet: Prosophic is new. As people post, topics, places and reporters appear, and you can follow them from their pages.
          </p>
        ) : (
          <>
            <Choices title="Topics" name="topic" items={topics} />
            <Choices title="Places" name="place" items={places} />
            <Choices title="Reporters" name="person" items={people} />
          </>
        )}
        <button type="submit" className="button button-primary mt-6 w-full">Finish</button>
      </form>
      <SkipLinks step="follow" next={next} skipStep={false} />
    </section>
  );
}
