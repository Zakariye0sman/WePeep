// Settings: everything a person can change about their own account, in one place. Their profile (name, a line
// about themselves, their place), who may message them and whom they have blocked, the light or dark look, the app's
// introduction, and signing out or deleting the account. Every control here does something: there are no switches for
// things the site does not do.
import type { Metadata } from "next";
import Link from "next/link";

import { blockAction, deleteAccountAction, messagesFromAction, updateProfileAction } from "@/app/actions";
import { signOut } from "@/auth";
import { ActionForm } from "@/components/action-form";
import { ReplayIntro } from "@/components/app-intro";
import { PlaceField } from "@/components/place-field";
import { ThemeToggle } from "@/components/theme-toggle";
import { db } from "@/lib/db";
import { MESSAGES_FROM, MESSAGES_FROM_LABEL } from "@/lib/messages";
import { knownPlaceNames } from "@/lib/places/home";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

function Part({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="card mt-5 p-4">
      <h2 id={id} className="kicker">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export default async function SettingsPage() {
  const viewer = await requireViewer("/settings");
  const [me, places, blocked] = await Promise.all([
    db.user.findUnique({ where: { id: viewer.id }, select: { email: true, displayName: true, bio: true, messagesFrom: true, homeLocation: { select: { name: true } } } }),
    knownPlaceNames(),
    db.block.findMany({ where: { blockerId: viewer.id }, orderBy: { createdAt: "desc" }, select: { blocked: { select: { id: true, username: true, displayName: true } } } }),
  ]);

  return (
    <div className="mx-auto max-w-xl">
      {/* (in the app the bar at the top already says "Settings") */}
      <h1 className="headline text-3xl app:sr-only">Settings</h1>

      <Part id="settings-profile" title="Profile">
        <p>
          You are <span className="font-semibold">@{viewer.username}</span>. <Link href={`/u/${viewer.username}`} className="link">See your profile</Link>
        </p>
        <ActionForm action={updateProfileAction} submitLabel="Save profile" className="mt-3 space-y-3" resetOnSuccess={false}>
          <div>
            <label htmlFor="displayName" className="label">Display name (optional)</label>
            <input id="displayName" name="displayName" maxLength={60} defaultValue={me?.displayName ?? ""} className="field" />
            <p className="hint mt-1">It does not have to be your real name.</p>
          </div>
          <div>
            <label htmlFor="bio" className="label">About you (optional)</label>
            <textarea id="bio" name="bio" rows={3} maxLength={500} defaultValue={me?.bio ?? ""} className="field" />
          </div>
          <PlaceField
            id="home-place"
            label="Your place (optional)"
            places={places}
            defaultValue={me?.homeLocation?.name ?? ""}
            hint="The Local tab on Home shows it, and it is shown on your profile. Empty it to remove it. Only the place's name is kept, never where you are."
          />
        </ActionForm>
      </Part>

      <Part id="settings-messages" title="Messages">
        <ActionForm action={messagesFromAction} submitLabel="Save" submitClassName="button button-small" resetOnSuccess={false}>
          <fieldset>
            <legend className="label">Who may start a conversation with you?</legend>
            {MESSAGES_FROM.map((value) => (
              <label key={value} className="flex items-center gap-3 py-1.5">
                <input type="radio" name="messagesFrom" value={value} defaultChecked={(me?.messagesFrom ?? "EVERYONE") === value} className="h-5 w-5 accent-[var(--brand)]" /> {MESSAGES_FROM_LABEL[value]}
              </label>
            ))}
          </fieldset>
          <p className="hint mt-1">Someone you have written to can always answer you.</p>
        </ActionForm>

        <h3 className="mt-5 font-semibold">People you have blocked</h3>
        {blocked.length === 0 ? (
          <p className="mt-1 text-ink-soft">Nobody. You can block a person from inside a conversation with them.</p>
        ) : (
          <ul className="mt-2 divide-y divide-rule">
            {blocked.map(({ blocked: person }) => (
              <li key={person.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate">{person.displayName ? `${person.displayName} (@${person.username})` : `@${person.username}`}</span>
                <form action={blockAction}>
                  <input type="hidden" name="userId" value={person.id} />
                  <input type="hidden" name="block" value="no" />
                  <button type="submit" className="button button-small">Unblock</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Part>

      <Part id="settings-look" title="Appearance">
        <div className="flex items-center justify-between gap-3">
          <span>Light or dark</span>
          <ThemeToggle />
        </div>
        <p className="hint mt-1">Kept on this device only.</p>
      </Part>

      <Part id="settings-app" title="The app">
        <div className="flex flex-wrap gap-3">
          <ReplayIntro className="button button-small" />
          <Link href="/app" className="button button-small app:hidden">Get the app</Link>
        </div>
      </Part>

      <Part id="settings-account" title="Account">
        <p>
          Signed in as <span className="font-semibold">{me?.email}</span>
        </p>
        <p className="hint mt-1">Only you see this. Your email signs you in and is never shown to anyone else.</p>
        <form
          className="mt-3"
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/" });
          }}
        >
          <button type="submit" className="button">Sign out</button>
        </form>

        <details className="mt-5">
          <summary className="link cursor-pointer">Delete your account</summary>
          <div className="mt-3 rounded-lg border border-rule-strong p-4">
            <p className="font-semibold">This cannot be undone.</p>
            <p className="mt-1 text-sm">
              Deleting your account permanently removes your posts and replies and the discussion under them, your claims and their analyses, evidence you attached to anyone&apos;s claims, your uploaded files, the private messages you sent, and your likes, follows and flags. Your username becomes free for someone else to take. <Link href="/privacy#rights" className="link">Privacy Policy</Link>
            </p>
            <ActionForm action={deleteAccountAction} submitLabel="Delete my account for good" className="mt-3" submitClassName="button" resetOnSuccess={false}>
              <label htmlFor="confirm-delete" className="label">Type your username, {viewer.username}, to confirm</label>
              <input id="confirm-delete" name="confirm" required autoComplete="off" autoCapitalize="none" spellCheck={false} className="field" />
            </ActionForm>
          </div>
        </details>
      </Part>
    </div>
  );
}
