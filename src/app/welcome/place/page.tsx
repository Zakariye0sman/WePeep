// Setting up, step 4: your place. Optional. Discover opens on it, and it is named on your profile;
// only the place's name is kept.
import type { Metadata } from "next";

import { savePlaceAction } from "@/app/welcome/actions";
import { settingUp } from "@/app/welcome/guard";
import { SkipLinks, StepHeader } from "@/components/accounts/onboarding";
import { PlaceField } from "@/components/accounts/place-field";
import { db } from "@/lib/db";
import { knownPlaceNames } from "@/lib/places/home";

export const metadata: Metadata = { title: "Your place" };

export default async function WelcomePlacePage({ searchParams }: PageProps<"/welcome/place">) {
  const { userId, next } = await settingUp((await searchParams).next);
  const [places, me] = await Promise.all([knownPlaceNames(), db.user.findUnique({ where: { id: userId }, select: { homeLocation: { select: { name: true } } } })]);

  return (
    <section className="rise-in max-w-md" aria-labelledby="place-title">
      <StepHeader step="place" />
      <h1 id="place-title" className="headline text-3xl">Where are you?</h1>
      <p className="mt-2 text-ink-soft">
        Choose your town, city or neighbourhood, and Discover will open there. Your place is shown on your profile, so pick one you are happy for people to see.
      </p>
      <form action={savePlaceAction} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={next} />
        <PlaceField id="place" label="Your place (optional)" places={places} defaultValue={me?.homeLocation?.name ?? ""} />
        <button type="submit" className="button button-primary w-full">Continue</button>
      </form>
      <SkipLinks step="place" next={next} />
    </section>
  );
}
