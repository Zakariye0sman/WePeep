// Joining, step 2 of 2: your place. Optional. It decides what Home's Local tab shows and is named on your profile;
// only the place's name is kept.
import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { PlaceField } from "@/components/place-field";
import { Logo } from "@/components/site-header";
import { db } from "@/lib/db";
import { knownPlaceNames, setHomePlace } from "@/lib/places/home";
import { safeReturnPath } from "@/lib/session";

export const metadata: Metadata = { title: "Your place" };

export default async function WelcomePlacePage({ searchParams }: PageProps<"/welcome/place">) {
  const query = await searchParams;
  const next = safeReturnPath(query.next);
  const session = await auth();
  if (!session?.user?.id) redirect("/signin");
  if (!session.user.username) redirect(`/welcome?next=${encodeURIComponent(next)}`);
  const [places, me] = await Promise.all([
    knownPlaceNames(),
    db.user.findUnique({ where: { id: session.user.id }, select: { homeLocation: { select: { name: true } } } }),
  ]);

  async function save(formData: FormData) {
    "use server";
    const current = await auth();
    if (!current?.user?.id) redirect("/signin");
    const back = safeReturnPath(String(formData.get("next") ?? "/"));
    const name = String(formData.get("place") ?? "").trim();
    if (name) await setHomePlace(current.user.id, name);
    revalidatePath("/", "layout");
    redirect(back);
  }

  return (
    <section className="max-w-md" aria-labelledby="place-title">
      <Link href="/" aria-label="Prosophic, home" className="mb-6 inline-block"><Logo className="h-12 w-12" /></Link>
      <p className="kicker">Step 2 of 2</p>
      <h1 id="place-title" className="headline text-3xl">Where are you?</h1>
      <p className="mt-2 text-ink-soft">
        Choose your town, city or neighbourhood, and the Local tab on Home will show what is reported there. Your place is shown on your profile, so pick one you are happy for people to see, or skip this.
      </p>
      <form action={save} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={next} />
        <PlaceField id="place" label="Your place (optional)" places={places} defaultValue={me?.homeLocation?.name ?? ""} />
        <button type="submit" className="button button-primary w-full">Continue</button>
      </form>
      <p className="mt-4 text-center">
        <Link href={next} className="link">Skip for now</Link>
      </p>
      <p className="hint mt-4">You can change or remove your place at any time from your profile.</p>
    </section>
  );
}
