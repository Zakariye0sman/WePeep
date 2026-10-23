// Setting up, step 2: your profile. A picture (saved as soon as it is chosen, like in Settings), a line about yourself,
// and who may send you private messages. All optional.
import type { Metadata } from "next";

import { saveProfileAction } from "@/app/welcome/actions";
import { settingUp } from "@/app/welcome/guard";
import { AvatarPicker } from "@/components/settings/avatar-picker";
import { SkipLinks, StepHeader } from "@/components/accounts/onboarding";
import { db } from "@/lib/db";
import { MESSAGES_FROM, MESSAGES_FROM_LABEL } from "@/lib/messages";

export const metadata: Metadata = { title: "Your profile" };

export default async function WelcomeProfilePage({ searchParams }: PageProps<"/welcome/profile">) {
  const { userId, next } = await settingUp((await searchParams).next);
  const me = await db.user.findUnique({ where: { id: userId }, select: { username: true, displayName: true, avatarId: true, bio: true, messagesFrom: true } });

  return (
    <section className="rise-in max-w-md" aria-labelledby="profile-title">
      <StepHeader step="profile" />
      <h1 id="profile-title" className="headline text-3xl">Your profile</h1>
      <div className="mt-5">
        <AvatarPicker person={{ avatarId: me?.avatarId ?? null, username: me?.username ?? null, displayName: me?.displayName ?? null }} />
      </div>
      <form action={saveProfileAction} className="mt-5 space-y-5">
        <input type="hidden" name="next" value={next} />
        <div>
          <label htmlFor="bio" className="label">About you <span className="font-normal text-ink-soft">(optional)</span></label>
          <textarea id="bio" name="bio" rows={3} maxLength={500} defaultValue={me?.bio ?? ""} className="field" />
        </div>
        <fieldset>
          <legend className="label">Who can send you private messages?</legend>
          <div className="mt-1 space-y-2">
            {MESSAGES_FROM.map((value) => (
              <label key={value} className="flex items-center gap-3">
                <input type="radio" name="messagesFrom" value={value} defaultChecked={(me?.messagesFrom ?? "EVERYONE") === value} className="h-5 w-5 accent-[var(--brand)]" />
                {MESSAGES_FROM_LABEL[value]}
              </label>
            ))}
          </div>
        </fieldset>
        <button type="submit" className="button button-primary w-full">Continue</button>
      </form>
      <SkipLinks step="profile" next={next} />
    </section>
  );
}
