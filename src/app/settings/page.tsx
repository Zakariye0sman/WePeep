// Settings: everything a person can change about their own account, in one place. Their profile (picture, name, a
// line about themselves, their place), their privacy, which notifications they get, who may message them and whom
// they have blocked, the light or dark look, and their account (signing out here or everywhere, a copy of their
// data, deleting it). Every control here does something: there are no switches for things the site does not do.
import type { Metadata } from "next";
import Link from "next/link";

import { blockAction, deleteAccountAction, messagesFromAction, muteAction, mutedWordAction, newsTopicsAction, notificationChoicesAction, privacyAction, signOutEverywhereAction, unmuteWordAction, updateProfileAction } from "@/app/actions";
import { signOut } from "@/auth";
import { ActionForm } from "@/components/action-form";
import { AvatarPicker } from "@/components/avatar-picker";
import { CoverPicker } from "@/components/cover-picker";
import { DeviceSettings } from "@/components/device-settings";
import { HapticsToggle } from "@/components/haptics-toggle";
import { PhoneNotifications } from "@/components/phone-notifications";
import { PlaceField } from "@/components/place-field";
import { TopicChoices } from "@/components/topic-choices";
import { ThemeToggle } from "@/components/theme-toggle";
import { db } from "@/lib/db";
import { newsTopicsOf } from "@/lib/interests";
import { MESSAGES_FROM, MESSAGES_FROM_LABEL } from "@/lib/messages";
import { NOTIFICATION_CHOICES, mutedChoices } from "@/lib/notifications";
import { knownPlaceNames } from "@/lib/places/home";
import { WORD_MAX } from "@/lib/mutes";
import { pushPublicKey } from "@/lib/push";
import { AUDIENCES, AUDIENCE_LABEL, WEBSITE_MAX, privacySelect } from "@/lib/profile";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

function Part({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="card mt-5 scroll-mt-20 p-4">
      <h2 id={id} className="kicker">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const box = "h-5 w-5 shrink-0 accent-[var(--brand)]";

function Tick({ name, on, children }: { name: string; on: boolean; children: React.ReactNode }) {
  return (
    <label className="flex items-center gap-3 py-1.5">
      <input type="checkbox" name={name} defaultChecked={on} className={box} /> <span>{children}</span>
    </label>
  );
}

function Choice({ name, legend, value, options }: { name: string; legend: string; value: string; options: readonly string[] }) {
  return (
    <div>
      <label htmlFor={`choice-${name}`} className="label">{legend}</label>
      <select id={`choice-${name}`} name={name} defaultValue={value} className="field">
        {options.map((option) => (
          <option key={option} value={option}>{AUDIENCE_LABEL[option as keyof typeof AUDIENCE_LABEL]}</option>
        ))}
      </select>
    </div>
  );
}

export default async function SettingsPage() {
  const viewer = await requireViewer("/settings");
  const [me, places, blocked, topics, mutedPeople, mutedWords] = await Promise.all([
    db.user.findUnique({
      where: { id: viewer.id },
      select: { email: true, username: true, displayName: true, bio: true, avatarId: true, coverId: true, website: true, verifiedAs: true, messagesFrom: true, mutedNotifications: true, nearbyAlerts: true, homeLocation: { select: { name: true } }, ...privacySelect },
    }),
    knownPlaceNames(),
    db.block.findMany({ where: { blockerId: viewer.id }, orderBy: { createdAt: "desc" }, select: { blocked: { select: { id: true, username: true, displayName: true } } } }),
    newsTopicsOf(viewer.id),
    db.mute.findMany({ where: { muterId: viewer.id }, orderBy: { createdAt: "desc" }, select: { muted: { select: { id: true, username: true, displayName: true } } } }),
    db.mutedWord.findMany({ where: { userId: viewer.id }, orderBy: { word: "asc" }, select: { id: true, word: true } }),
  ]);
  if (!me) return null;
  const muted = mutedChoices(me.mutedNotifications);

  return (
    <div className="mx-auto max-w-xl">
      {/* (in the app the bar at the top already says "Settings") */}
      <h1 className="headline text-3xl app:sr-only">Settings</h1>

      <Part id="settings-profile" title="Profile">
        <p>
          You are <span className="font-semibold">@{viewer.username}</span>. <Link href={`/u/${viewer.username}`} className="link">See your profile</Link>
        </p>
        <div className="mt-3">
          <AvatarPicker person={{ avatarId: me.avatarId, username: me.username, displayName: me.displayName }} />
        </div>
        <div className="mt-4">
          <CoverPicker coverId={me.coverId} />
        </div>
        <ActionForm action={updateProfileAction} submitLabel="Save profile" className="mt-4 space-y-3" resetOnSuccess={false}>
          <div>
            <label htmlFor="displayName" className="label">Display name (optional)</label>
            <input id="displayName" name="displayName" maxLength={60} defaultValue={me.displayName ?? ""} className="field" />
            {/* (lib/verified.ts: the check mark belongs to the name it was given for) */}
            {me.verifiedAs ? <p className="hint mt-1">Changing it takes your check mark away until your account is confirmed again.</p> : null}
            <p className="hint mt-1">It does not have to be your real name.</p>
          </div>
          <div>
            <label htmlFor="bio" className="label">About you (optional)</label>
            <textarea id="bio" name="bio" rows={3} maxLength={500} defaultValue={me.bio ?? ""} className="field" />
          </div>
          <div>
            <label htmlFor="website" className="label">Link (optional)</label>
            <input id="website" name="website" inputMode="url" autoComplete="url" maxLength={WEBSITE_MAX} defaultValue={me.website ?? ""} placeholder="example.com" className="field" />
          </div>
          <PlaceField
            id="home-place"
            label="Your place (optional)"
            places={places}
            defaultValue={me.homeLocation?.name ?? ""}
            hint="Discover opens on it. Empty it to remove it. Only the place's name is kept, never where you are."
          />
        </ActionForm>
      </Part>

      <Part id="settings-topics" title="News topics">
        <ActionForm action={newsTopicsAction} submitLabel="Save topics" resetOnSuccess={false}>
          <TopicChoices chosen={topics} legend="Shown first on the News page" />
        </ActionForm>
      </Part>

      <Part id="settings-privacy" title="Privacy">
        <ActionForm action={privacyAction} submitLabel="Save privacy" className="space-y-3" resetOnSuccess={false}>
          <fieldset>
            <legend className="label">Your profile</legend>
            <Tick name="showPlace" on={me.showPlace}>Show my place on my profile</Tick>
            <Tick name="searchable" on={me.searchable}>Let people find me by searching for my name</Tick>
            <Tick name="showFollows" on={me.showFollows}>Show who I follow and who follows me</Tick>
          </fieldset>
          <fieldset className="space-y-3">
            <legend className="label">Your posts</legend>
            <Choice name="repliesFrom" legend="Who may reply to your posts" value={me.repliesFrom} options={AUDIENCES} />
            <p className="hint">A claim you make can always be challenged with evidence, whoever may reply.</p>
            <Choice name="mentionsFrom" legend="Who may mention you" value={me.mentionsFrom} options={AUDIENCES} />
          </fieldset>
          <fieldset>
            <legend className="label">Your messages</legend>
            <Tick name="readReceipts" on={me.readReceipts}>Show people when I have seen their message</Tick>
            <Tick name="showActive" on={me.showActive}>Show people I talk with when I was last here</Tick>
            <p className="hint mt-1">Each works both ways: switch one off and you do not see it for other people either.</p>
          </fieldset>
          <fieldset>
            <legend className="label">What you see</legend>
            <Tick name="coverSensitive" on={me.coverSensitive}>Cover pictures and videos that show injury, violence or death until I choose to see them</Tick>
          </fieldset>
        </ActionForm>
      </Part>

      <Part id="settings-notifications" title="Notifications">
        <ActionForm action={notificationChoicesAction} submitLabel="Save notifications" resetOnSuccess={false}>
          <fieldset>
            <legend className="label">Tell me about</legend>
            {NOTIFICATION_CHOICES.map((choice) => (
              <Tick key={choice.key} name={`tell-${choice.key}`} on={!muted.includes(choice.key)}>{choice.label}</Tick>
            ))}
          </fieldset>
          {/* (reports from one's own place, as they come: off unless asked for; lib/nearby.ts) */}
          <fieldset className="mt-3">
            <legend className="label">Near you</legend>
            <Tick name="nearbyAlerts" on={me.nearbyAlerts}>New reports from {me.homeLocation?.name ?? "my place"}, three a day at most</Tick>
            {!me.homeLocation ? <p className="hint mt-1">Set your place first, under Profile.</p> : null}
          </fieldset>
          <p className="hint mt-1">You are always told of a sign-in to your account, a change to it, and a moderator&apos;s decision about your post or your flag.</p>
        </ActionForm>
        <PhoneNotifications publicKey={pushPublicKey()} />
      </Part>

      <Part id="settings-messages" title="Messages">
        <ActionForm action={messagesFromAction} submitLabel="Save" submitClassName="button button-small" resetOnSuccess={false}>
          <fieldset>
            <legend className="label">Who may start a conversation with you?</legend>
            {MESSAGES_FROM.map((value) => (
              <label key={value} className="flex items-center gap-3 py-1.5">
                <input type="radio" name="messagesFrom" value={value} defaultChecked={me.messagesFrom === value} className={box} /> {MESSAGES_FROM_LABEL[value]}
              </label>
            ))}
          </fieldset>
          <p className="hint mt-1">A message from someone you do not follow waits as a request until you accept it.</p>
        </ActionForm>

        <h3 className="mt-5 font-semibold">People you have blocked</h3>
        {blocked.length === 0 ? (
          <p className="mt-1 text-ink-soft">Nobody.</p>
        ) : (
          <ul className="mt-2 divide-y divide-rule">
            {blocked.map(({ blocked: person }) => (
              <li key={person.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate">{person.displayName ? `${person.displayName} (@${person.username})` : `@${person.username}`}</span>
                <form action={blockAction}>
                  <input type="hidden" name="userId" value={person.id} />
                  <input type="hidden" name="block" value="no" />
                  <input type="hidden" name="returnTo" value="/settings" />
                  <button type="submit" className="button button-small">Unblock</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Part>

      <Part id="settings-muted" title="Muted">
        {/* (muted: what they post, comment and repost, and whatever has a muted word in it, stays out of your feeds and
            clips and folds away in comments; they notify you of nothing; nobody is told: lib/mutes.ts) */}
        <h3 className="font-semibold">People</h3>
        {mutedPeople.length === 0 ? (
          <p className="mt-1 text-ink-soft">Nobody. Mute someone from their profile.</p>
        ) : (
          <ul className="mt-2 divide-y divide-rule">
            {mutedPeople.map(({ muted: person }) => (
              <li key={person.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate">{person.displayName ? `${person.displayName} (@${person.username})` : `@${person.username}`}</span>
                <form action={muteAction}>
                  <input type="hidden" name="userId" value={person.id} />
                  <input type="hidden" name="mute" value="no" />
                  <input type="hidden" name="returnTo" value="/settings" />
                  <button type="submit" className="button button-small">Unmute</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <h3 className="mt-5 font-semibold">Words and phrases</h3>
        <ActionForm action={mutedWordAction} submitLabel="Mute" submitClassName="button button-small" className="mt-2 space-y-2">
          <label htmlFor="muted-word" className="sr-only">A word or phrase to mute</label>
          <input id="muted-word" name="word" required maxLength={WORD_MAX} autoComplete="off" className="field" />
        </ActionForm>
        {mutedWords.length ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {mutedWords.map((one) => (
              <li key={one.id}>
                <form action={unmuteWordAction} className="flex items-center gap-1 rounded-full border border-rule bg-raised py-0.5 pl-3 pr-1 text-sm">
                  <span>{one.word}</span>
                  <input type="hidden" name="wordId" value={one.id} />
                  <button type="submit" className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-surface" aria-label={`Unmute ${one.word}`} title="Unmute">
                    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
      </Part>

      <Part id="settings-look" title="Appearance">
        <div className="flex items-center justify-between gap-3">
          <span>Light or dark</span>
          <ThemeToggle />
        </div>
        <HapticsToggle />
        <DeviceSettings />
        <p className="hint mt-1">Kept on this device only.</p>
      </Part>

      {/* (on the website only: in the app there is nothing to get) */}
      <div className="app:hidden">
        <Part id="settings-app" title="The app">
          <Link href="/app" className="button button-small">Get the app</Link>
        </Part>
      </div>

      <Part id="settings-account" title="Account">
        <p>
          Signed in as <span className="font-semibold">{me.email}</span>
        </p>
        <p className="hint mt-1">Only you see this. Your email signs you in and is never shown to anyone else.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/" });
            }}
          >
            <button type="submit" className="button">Sign out</button>
          </form>
          <form action={signOutEverywhereAction} data-acts>
            <button type="submit" className="button">Sign out everywhere</button>
          </form>
        </div>

        <h3 className="mt-5 font-semibold">Your data</h3>
        <p className="mt-2" data-acts>
          <a href="/api/account/export" download className="button button-small">Download your data</a>
        </p>
        <p className="hint mt-1">One file with everything Prosophic holds about you. <Link href="/privacy#rights" className="link">Privacy Policy</Link></p>

        <details className="mt-5">
          <summary className="link cursor-pointer">Delete your account</summary>
          <div className="mt-3 rounded-lg border border-rule-strong p-4">
            <p className="font-semibold">This cannot be undone.</p>
            <p className="mt-1 text-sm">
              Deleting your account permanently removes your posts and replies and the discussion under them, your claims and their analyses, evidence you attached to anyone&apos;s claims, your uploaded files and profile picture, the private messages you sent, and your likes, follows and flags. Your username becomes free for someone else to take.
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
