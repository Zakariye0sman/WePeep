// Setting up, step 2: your place. Optional. It decides what Home's Local tab shows and is named on your profile;
// only the place's name is kept.
import type { Metadata } from "next";

import { savePlaceAction } from "@/app/welcome/actions";
import { settingUp } from "@/app/welcome/guard";
import { SkipLinks, StepHeader } from "@/components/onboarding";
import { PlaceField } from "@/components/place-field";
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
        Choose your town, city or neighbourhood, and the Local tab on Home will show what is reported there. Your place is shown on your profile, so pick one you are happy for people to see, or skip this.
      </p>
      <form action={savePlaceAction} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={next} />
        <PlaceField id="place" label="Your place (optional)" places={places} defaultValue={me?.homeLocation?.name ?? ""} />
        <button type="submit" className="button button-primary w-full">Continue</button>
      </form>
      <SkipLinks step="place" next={next} />
      <p className="hint mt-4 text-center">You can change or remove your place at any time from your profile.</p>
    </section>
  );
}
