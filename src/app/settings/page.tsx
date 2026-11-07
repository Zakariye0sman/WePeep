// Settings: everything a person can change about their own account, in one place, as sections with a search (the
// owner's spec, 29 October 2026: "Organize settings into clear sections with a search bar"; "Put Safety near the top";
// "Make the most important safety options reachable in two taps or fewer": the panic button is on the You screen, and
// again at the top of Safety). Each section is a line that opens where it is, as a phone's settings are (the owner, 31
// October 2026: the look of the apps people know). Safety (the panic button and what it does, emergency contacts, the
// app lock, posting anonymously and the place's delay, comments, Limits, where they are signed in); their profile; what
// their feeds show; their privacy; notifications; who may message them; whom they blocked, restricted or muted;
// wellbeing (Calm mode, less data, quiet hours, time in the app); how the app looks; and their account (a copy of their data, deleting it). Every control here does
// something: there are no switches for things the site does not do.
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";

import { askCheckMarkAction, blockAction, briefingAction, findableAction, deleteAccountAction, pauseAccountAction, proveWebsiteAction, removeSavedSearchAction, unpauseAccountAction, emergencyContactAction, endSignInAction, feedSettingsAction, genresAction, messagesFromAction, muteAction, mutedWordAction, notificationChoicesAction, privacyAction, quietHoursAction, resetNotInterestedAction, restrictAction, safetySettingsAction, signOutEverywhereAction, unmuteWordAction, updateProfileAction } from "@/app/actions";
import { AppLockSetup } from "@/components/safety/app-lock";
import { PanicButton, PanicWipeChoice } from "@/components/safety/panic-button";
import { WellbeingSettings } from "@/components/safety/wellbeing";
import { SettingsSearch } from "@/components/settings/settings-search";
import { QuietZone } from "@/components/settings/quiet-zone";
import { Chevron, RowIcon, type RowIconName } from "@/components/shell/row-icon";
import { SESSION_COOKIE } from "@/lib/accounts/on-this-phone";
import { PLACE_DELAYS, PLACE_DELAY_WORDS } from "@/lib/posts/anonymous";
import { waitingComments } from "@/lib/safety/comments";
import { EMERGENCY_CONTACTS_MAX, PANIC_HIDES_HOURS, contactsOf, panicDoes } from "@/lib/safety/panic";
import { signInsOf } from "@/lib/safety/sessions";
import { removePasskeyAction } from "@/app/passkey-actions";
import { AddPasskey } from "@/components/settings/add-passkey";
import { PASSKEY_FRESH_MINUTES, PASSKEY_NAME_MAX, passkeysOf, signedInJustNow } from "@/lib/accounts/passkeys";
import { ActionForm } from "@/components/shell/action-form";
import { NEARBY_RADII } from "@/lib/notifications/nearby";
import { REPORTER_TYPE_WORDS } from "@/lib/accounts/record";
import { AvatarPicker } from "@/components/settings/avatar-picker";
import { CoverPicker } from "@/components/settings/cover-picker";
import { AutoplayToggle, DeviceSettings, LessDataToggle } from "@/components/settings/device-settings";
import { CalmToggle } from "@/components/settings/calm";
import { CompactSetting } from "@/components/feed/compact";
import { HideCountsToggle } from "@/components/settings/hide-counts";
import { HapticsToggle } from "@/components/settings/haptics-toggle";
import { PhoneNotifications } from "@/components/settings/phone-notifications";
import { PlaceField } from "@/components/accounts/place-field";
import { GenreChoices } from "@/components/accounts/genre-choices";
import { ThemeToggle } from "@/components/settings/theme-toggle";
import { db } from "@/lib/db";
import { genresOf } from "@/lib/accounts/interests";
import { MESSAGES_FROM, MESSAGES_FROM_LABEL } from "@/lib/messages";
import { NOTIFICATION_CHOICES, mutedChoices } from "@/lib/notifications";
import { knownPlaceNames } from "@/lib/places/home";
import { WORD_MAX } from "@/lib/moderation/mutes";
import { pushPublicKey } from "@/lib/notifications/push";
import { AUDIENCES, AUDIENCE_LABEL, LINKS_MAX, WEBSITE_MAX, privacySelect } from "@/lib/accounts/profile";
import { domainProved, recordName } from "@/lib/accounts/domain";
import { PRONOUNS_MAX } from "@/lib/accounts/about";
import { CHECK_HOW_MAX, VERIFIED_AS_MAX, checkMarkAsked } from "@/lib/accounts/verified";
import { SAVED_SEARCHES_MAX, SEARCH_ALERTS_PER_DAY, savedSearchesOf } from "@/lib/search/saved";
import { hostOf } from "@/lib/site/text";
import { requireViewer } from "@/lib/accounts/session";
import { supervisionOf } from "@/lib/accounts/teens";
import { serverT } from "@/lib/site/i18n-server";
import { isLang } from "@/lib/site/i18n";
import { LanguageChoice } from "@/components/shell/language";
import { mailIsConfigured } from "@/lib/accounts/dev-mail";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const WHEN = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/** A section: a line, which opens where it is (components/settings/settings-search.tsx opens the one an address names). */
async function Part({ id, title, icon, children }: { id: string; title: string; icon: RowIconName; children: React.ReactNode }) {
  const t = await serverT();
  return (
    <details className="group -mx-4 border-b border-rule" data-settings-part>
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3.5 px-4 hover:bg-surface [&::-webkit-details-marker]:hidden">
        <RowIcon name={icon} />
        <h2 id={id} className="min-w-0 flex-1 scroll-mt-20 font-medium">{t(title)}</h2>
        <Chevron className="transition-transform group-open:rotate-90" />
      </summary>
      <div className="px-4 pb-6 pt-1">{children}</div>
    </details>
  );
}

const box = "h-5 w-5 shrink-0 accent-[var(--brand)]";

/** (a switch at the end of its line: globals.css, "Settings") */
function Tick({ name, on, children }: { name: string; on: boolean; children: React.ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-4 py-2">
      <span>{children}</span> <input type="checkbox" name={name} defaultChecked={on} className={box} />
    </label>
  );
}

/** Someone on one of the lists of people, with the button that takes them off it. */
function Person({ children, label, field, userId }: { children: React.ReactNode; label: string; field: { action: (form: FormData) => Promise<void>; name: string; value: string }; userId: string }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <span className="min-w-0 truncate">{children}</span>
      <form action={field.action}>
        <input type="hidden" name="userId" value={userId} />
        <input type="hidden" name={field.name} value={field.value} />
        <input type="hidden" name="returnTo" value="/settings" />
        <button type="submit" className="button button-small">{label}</button>
      </form>
    </li>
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
  const signedInWith = (await cookies()).get(SESSION_COOKIE)?.value ?? null;
  const [me, places, blocked, topics, mutedPeople, mutedWords, contacts, restricted, waiting, signIns] = await Promise.all([
    db.user.findUnique({
      where: { id: viewer.id },
      select: {
        email: true, username: true, displayName: true, bio: true, avatarId: true, coverId: true, website: true, links: true, domainVerified: true, domainToken: true, pronouns: true, verifiedAs: true, messagesFrom: true, mutedNotifications: true, nearbyAlerts: true, nearbyRadiusKm: true, coverageAlerts: true, reporterType: true, homeLocation: { select: { name: true } }, ...privacySelect,
        teen: true, pausedAt: true, language: true, findableByEmail: true, anonymousByDefault: true, placeDelayMinutes: true, panicHide: true, panicTell: true, panicSignOut: true, limitsUntil: true, approveComments: true, hiddenCommentWords: true, hideUnverified: true, defaultFeed: true, quietFrom: true, quietTo: true, quietZone: true, briefingHour: true, briefingZone: true, briefingEmail: true,
        _count: { select: { notInterested: true } },
      },
    }),
    knownPlaceNames(),
    db.block.findMany({ where: { blockerId: viewer.id }, orderBy: { createdAt: "desc" }, select: { blocked: { select: { id: true, username: true, displayName: true } } } }),
    genresOf(viewer.id),
    db.mute.findMany({ where: { muterId: viewer.id }, orderBy: { createdAt: "desc" }, select: { muted: { select: { id: true, username: true, displayName: true } } } }),
    db.mutedWord.findMany({ where: { userId: viewer.id }, orderBy: { word: "asc" }, select: { id: true, word: true } }),
    contactsOf(viewer.id),
    db.restrict.findMany({ where: { restricterId: viewer.id }, orderBy: { createdAt: "desc" }, select: { restricted: { select: { id: true, username: true, displayName: true } } } }),
    waitingComments(viewer.id),
    signInsOf(viewer.id, signedInWith),
  ]);
  const [passkeys, searches, asked, watched] = await Promise.all([
    passkeysOf(viewer.id),
    savedSearchesOf(viewer.id),
    checkMarkAsked(viewer.id),
    // (the places they watch, besides their own: lib/social/watch.ts)
    db.follow.findMany({ where: { followerId: viewer.id, alerts: true, locationId: { not: null } }, orderBy: { createdAt: "asc" }, select: { location: { select: { id: true, name: true } } } }),
  ]);
  // (a teen's time limits, set with their parent: lib/accounts/teens.ts)
  const teenLimits = me?.teen ? await supervisionOf(viewer.id) : null;
  if (!me) return null;
  const muted = mutedChoices(me.mutedNotifications);
  const now = new Date();
  const limitsOn = Boolean(me.limitsUntil && me.limitsUntil > now);
  const quietOn = me.quietFrom !== null && me.quietTo !== null;
  const nameOf = (person: { username: string | null; displayName: string | null }) => (person.displayName ? `${person.displayName} (@${person.username})` : `@${person.username}`);

  return (
    <div className="mx-auto max-w-xl">
      {/* (in the app the bar at the top already says "Settings") */}
      <h1 className="headline text-3xl app:sr-only">Settings</h1>
      <SettingsSearch />

      <Part id="settings-safety" title="Safety" icon="shield">
        {/* (first of all, the button for when it matters: it does what is chosen below; lib/safety/panic.ts) */}
        <PanicButton does={panicDoes(me, contacts.length)} />
        <ActionForm action={safetySettingsAction} submitLabel="Save safety settings" className="mt-4 space-y-4" resetOnSuccess={false}>
          <fieldset>
            <legend className="label">When you use the panic button</legend>
            <Tick name="panicHide" on={me.panicHide}>Hide my posts of the last {PANIC_HIDES_HOURS} hours (I can show them again from my profile)</Tick>
            <Tick name="panicTell" on={me.panicTell}>Tell my emergency contacts</Tick>
            <Tick name="panicSignOut" on={me.panicSignOut}>Sign me out everywhere</Tick>
          </fieldset>
          <fieldset>
            <legend className="label">Protecting you and your sources</legend>
            <Tick name="anonymousByDefault" on={me.anonymousByDefault}>Post as &ldquo;Anonymous source&rdquo; unless I choose otherwise</Tick>
            <p className="hint">Your name, picture and profile are not shown with the post. WePeop&apos;s moderators can still see who posted it, and the law can require WePeop to say.</p>
            <label className="mt-3 flex items-center justify-between gap-3">
              <span>Show where my posts were made</span>
              <select name="placeDelayMinutes" defaultValue={String(me.placeDelayMinutes)} disabled={me.teen} className="field w-auto py-1">
                {PLACE_DELAYS.map((minutes) => <option key={minutes} value={minutes}>{PLACE_DELAY_WORDS[minutes]}</option>)}
              </select>
            </label>
            <p className="hint mt-1">A delay keeps your place off the map until you are likely to have left. The post itself appears at once.</p>
          </fieldset>
          <fieldset>
            <legend className="label">Comments on your posts</legend>
            <Tick name="approveComments" on={me.approveComments}>Approve every comment before anyone else sees it</Tick>
            <label htmlFor="hidden-words" className="mt-2 block text-sm">Hold comments with these words until I approve them</label>
            <input id="hidden-words" name="hiddenCommentWords" maxLength={2000} defaultValue={me.hiddenCommentWords ?? ""} placeholder="Words or phrases, with commas between" autoComplete="off" className="field mt-1" />
            <p className="hint mt-1">A challenge with evidence always goes up at once: a claim can always be challenged.</p>
          </fieldset>
          <fieldset>
            <legend className="label">Limits</legend>
            <p className="text-sm">{limitsOn ? `On until ${DAY.format(me.limitsUntil!)}: ` : "For a wave of harassment: "}comments from people who do not follow you wait for your approval, and they cannot start a conversation with you.</p>
            <select name="limitsDays" defaultValue="" aria-label="Limits" className="field mt-2 w-auto py-1">
              <option value="">{limitsOn ? "Keep them as they are" : "Off"}</option>
              {[1, 3, 7, 14, 28].map((days) => <option key={days} value={days}>{limitsOn ? "Until" : "On for"} {days === 1 ? "a day" : `${days} days`}{limitsOn ? " from now" : ""}</option>)}
              {limitsOn ? <option value="off">Turn them off</option> : null}
            </select>
          </fieldset>
        </ActionForm>

        <h3 className="mt-5 font-semibold">On this phone</h3>
        <PanicWipeChoice />

        <h3 className="mt-5 font-semibold">Emergency contacts</h3>
        <p className="mt-1 text-sm">People on WePeop told when you use the panic button. Each is told when you add them. Up to {EMERGENCY_CONTACTS_MAX}.</p>
        {contacts.length ? (
          <ul className="mt-2 divide-y divide-rule" data-contacts>
            {contacts.map(({ contactId, contact }) => (
              <li key={contactId} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate">{nameOf(contact)}</span>
                <ActionForm action={emergencyContactAction} submitLabel="Take off" submitClassName="button button-small" resetOnSuccess={false}>
                  <input type="hidden" name="remove" value={contactId} />
                </ActionForm>
              </li>
            ))}
          </ul>
        ) : null}
        {contacts.length < EMERGENCY_CONTACTS_MAX ? (
          <ActionForm action={emergencyContactAction} submitLabel="Add" submitClassName="button button-small" className="mt-2 space-y-2">
            <label htmlFor="contact-username" className="sr-only">Their username</label>
            <input id="contact-username" name="username" required maxLength={40} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="@username" className="field" />
          </ActionForm>
        ) : null}
        <p className="hint mt-1">A text message to a phone number is not sent: that needs a paid service WePeop does not have yet.</p>

        <h3 className="mt-5 font-semibold">App lock</h3>
        <div className="mt-1">
          <AppLockSetup />
        </div>

        <h3 className="mt-5 font-semibold">Comments waiting for you</h3>
        {waiting.length ? (
          <ul className="mt-2 divide-y divide-rule" data-waiting-list>
            {waiting.slice(0, 20).map((comment) => (
              <li key={comment.id} className="py-2 text-sm">
                <Link href={`/post/${comment.rootId}#post-${comment.id}`} className="link">{nameOf(comment.author)}</Link>: <span className="text-ink-soft">{comment.body.slice(0, 120)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-ink-soft">None.</p>
        )}

        <h3 className="mt-5 font-semibold">Where you are signed in</h3>
        <p className="mt-1 text-sm">Each sign-in is by a link sent to your email or by a passkey, and you are told of every new one. Times are in UTC.</p>
        <ul className="mt-2 divide-y divide-rule" data-sign-ins>
          {signIns.map((signIn) => (
            <li key={signIn.mark} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span>
                {signIn.here ? <strong className="font-semibold">This phone or computer. </strong> : null}
                Signed in {WHEN.format(signIn.createdAt)}, last used {WHEN.format(signIn.usedAt)}{signIn.phoneNotified ? ", with notifications on" : ""}
              </span>
              {signIn.here ? null : (
                <form action={endSignInAction}>
                  <input type="hidden" name="mark" value={signIn.mark} />
                  <button type="submit" className="button button-small">Sign out</button>
                </form>
              )}
            </li>
          ))}
        </ul>
        <form action={signOutEverywhereAction} className="mt-3" data-acts>
          <button type="submit" className="button">Sign out everywhere</button>
        </form>

        {/* (lib/accounts/passkeys.ts: a passkey stays after "Sign out everywhere", so one that is not theirs is removed here) */}
        <h3 className="mt-5 font-semibold">Passkeys</h3>
        <p className="mt-1 text-sm">A passkey signs you in with your phone&apos;s fingerprint, face or PIN, instead of an emailed link. It stays on your phone or in your password manager. WePeop keeps only a public key, and never sees your fingerprint or face.</p>
        {passkeys.length ? (
          <ul className="mt-2 divide-y divide-rule" data-passkeys>
            {passkeys.map((passkey) => (
              <li key={passkey.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>
                  <strong className="font-semibold">{passkey.name}. </strong>
                  Added {WHEN.format(passkey.createdAt)}{passkey.usedAt ? `, last used ${WHEN.format(passkey.usedAt)}` : ", not used yet"}
                </span>
                <form action={removePasskeyAction} data-acts>
                  <input type="hidden" name="id" value={passkey.id} />
                  <button type="submit" className="button button-small" aria-label={`Remove the passkey ${passkey.name}`}>Remove</button>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
        <AddPasskey fresh={await signedInJustNow(viewer.id, signedInWith)} freshMinutes={PASSKEY_FRESH_MINUTES} nameMax={PASSKEY_NAME_MAX} />
      </Part>

      <Part id="settings-profile" title="Profile" icon="person">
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
            {/* (lib/accounts/verified.ts: the check mark belongs to the name it was given for) */}
            {me.verifiedAs ? <p className="hint mt-1">Changing it takes your check mark away until your account is confirmed again.</p> : null}
            <p className="hint mt-1">It does not have to be your real name.</p>
          </div>
          <div>
            <label htmlFor="pronouns" className="label">Pronouns (optional)</label>
            <input id="pronouns" name="pronouns" maxLength={PRONOUNS_MAX} defaultValue={me.pronouns ?? ""} placeholder="she/her, they/them" autoComplete="off" className="field" />
            <p className="hint mt-1">Shown under your name on your profile.</p>
          </div>
          <div>
            <label htmlFor="bio" className="label">About you (optional)</label>
            <textarea id="bio" name="bio" rows={3} maxLength={500} defaultValue={me.bio ?? ""} className="field" />
          </div>
          <div>
            <label htmlFor="reporter-type" className="label">What kind of reporter are you? (optional)</label>
            <select id="reporter-type" name="reporterType" defaultValue={me.reporterType ?? ""} className="field">
              <option value="">Not said</option>
              {(Object.keys(REPORTER_TYPE_WORDS) as (keyof typeof REPORTER_TYPE_WORDS)[]).map((kind) => <option key={kind} value={kind}>{REPORTER_TYPE_WORDS[kind]}</option>)}
            </select>
            <p className="hint mt-1">Shown on your profile, as you say it. A check mark is separate: WePeop gives it once it has confirmed who runs an account.</p>
          </div>
          <div>
            <label htmlFor="website" className="label">Links (optional)</label>
            <input id="website" name="website" inputMode="url" autoComplete="url" maxLength={WEBSITE_MAX} defaultValue={me.website ?? ""} placeholder="example.com" className="field" />
            {/* (up to four more, as Instagram and TikTok allow several: an outlet has several sites and accounts) */}
            <details className="mt-2" open={me.links.length > 0}>
              <summary className="link w-fit cursor-pointer text-sm">More links</summary>
              <div className="mt-2 space-y-2">
                {Array.from({ length: LINKS_MAX - 1 }, (_, at) => (
                  <input key={at} name="link" inputMode="url" autoComplete="off" maxLength={WEBSITE_MAX} defaultValue={me.links[at] ?? ""} placeholder="Another link" aria-label={`Link ${at + 2}`} className="field" />
                ))}
              </div>
            </details>
          </div>
          <PlaceField
            id="home-place"
            label="Your place (optional)"
            places={places}
            defaultValue={me.homeLocation?.name ?? ""}
            hint="Discover opens on it. Empty it to remove it. Only the place's name is kept, never where you are."
          />
        </ActionForm>
        {/* (a check mark, asked of an administrator: lib/accounts/verified.ts) */}
        {me.verifiedAs ? null : asked ? (
          <p className="mt-5 text-sm" data-check-asked>You asked for a check mark. An administrator will look at it, and you will be told what they decide.</p>
        ) : (
          <details className="mt-5">
            <summary className="link cursor-pointer">Ask for a check mark</summary>
            <div className="mt-3 rounded-2xl bg-surface p-4 text-sm">
              <p>A check mark says WePeop confirmed who runs this account, and as what. Tell us what to confirm, and how we can check it. Only an administrator reads it.</p>
              <ActionForm action={askCheckMarkAction} submitLabel="Ask for it" submitClassName="button button-small" className="mt-3 space-y-3">
                <label className="block">
                  <span className="label">What it would say</span>
                  <input name="as" required maxLength={VERIFIED_AS_MAX} placeholder="Reporter at the Kelso Gazette" className="field" />
                </label>
                <label className="block">
                  <span className="label">How we can check it</span>
                  <textarea name="how" required rows={3} maxLength={CHECK_HOW_MAX} placeholder="A staff page that names this account, a work email address we can write to, a press card" className="field" />
                </label>
              </ActionForm>
            </div>
          </details>
        )}
        {/* (for a newsroom or an organisation: its website's own records say the account is its own, lib/accounts/domain.ts) */}
        {me.website && hostOf(me.website) ? (
          domainProved(me) ? (
            <p className="mt-5 text-sm" data-domain-proved>{me.domainVerified} is proved yours: your profile shows its link in green, and says so under &ldquo;About this account&rdquo;.</p>
          ) : (
            <details className="mt-5">
              <summary className="link cursor-pointer">Prove {hostOf(me.website)} is yours</summary>
              <div className="mt-3 rounded-2xl bg-surface p-4 text-sm">
                <p>For a newsroom or an organisation: once your website&apos;s own records name this account, your profile shows the website&apos;s link in green, and says so under &ldquo;About this account&rdquo;. Only someone who runs the website can add the record.</p>
                {me.domainToken ? (
                  <>
                    <p className="mt-3">Where your website&apos;s domain is managed, add a TXT record:</p>
                    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                      <dt className="text-ink-soft">Name</dt>
                      <dd className="break-all font-mono" data-record-name>{recordName(me.website)}</dd>
                      <dt className="text-ink-soft">Value</dt>
                      <dd className="break-all font-mono" data-record-value>wepeop-verify={me.domainToken}</dd>
                    </dl>
                  </>
                ) : null}
                <ActionForm action={proveWebsiteAction} submitLabel={me.domainToken ? "Check now" : "Get the record to add"} submitClassName="button" resetOnSuccess={false}>
                  <input type="hidden" name="step" value={me.domainToken ? "check" : "record"} />
                </ActionForm>
              </div>
            </details>
          )
        ) : null}
      </Part>

      <Part id="settings-feed" title="Content and feed" icon="sliders">
        <ActionForm action={feedSettingsAction} submitLabel="Save" className="space-y-3" resetOnSuccess={false}>
          <Tick name="hideUnverified" on={me.hideUnverified}>Leave reports nobody has checked yet (labelled Unverified) out of my feeds</Tick>
          <p className="hint">Unverified means not checked yet, not wrong: breaking news is often unverified at first. A post&apos;s own page still opens.</p>
          <label className="flex items-center justify-between gap-3">
            <span>Home opens on</span>
            <select name="defaultFeed" defaultValue={me.defaultFeed ?? ""} className="field w-auto py-1">
              <option value="">Breaking (the usual)</option>
              <option value="following">Following</option>
            </select>
          </label>
        </ActionForm>
        {/* (headlines only: kept on this device, put on the page before it is drawn; a chip on Home until 7 November 2026) */}
        <CompactSetting />
        <p className="hint mt-3">Calm mode (summaries, no autoplay, upsetting pictures covered) is under <a href="#settings-wellbeing" className="link">Wellbeing</a>.</p>
        {me._count.notInterested ? (
          <form action={resetNotInterestedAction} className="mt-3 flex items-center justify-between gap-3 text-sm" data-acts>
            <span>You said you are not interested in {me._count.notInterested === 1 ? "1 post" : `${me._count.notInterested} posts`}.</span>
            <button type="submit" className="button button-small">Clear them</button>
          </form>
        ) : null}

        <h3 className="mt-5 font-semibold">What you watch</h3>
        <ActionForm action={genresAction} submitLabel="Save" className="mt-2" resetOnSuccess={false}>
          <GenreChoices chosen={topics} legend="Each is a feed of its own in the clips, a swipe to the side" />
        </ActionForm>
      </Part>

      <Part id="settings-privacy" title="Privacy" icon="lock">
        {me.teen ? <p className="hint mb-3">Your account has the strongest settings, and they stay on until you turn 17.</p> : null}
        <ActionForm action={privacyAction} submitLabel="Save privacy" submitClassName={me.teen ? "hidden" : undefined} className="space-y-3" resetOnSuccess={false}>
          <fieldset disabled={me.teen} className="space-y-3">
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
            <Choice name="footageFrom" legend="Who may respond to your posts with footage" value={me.footageFrom} options={AUDIENCES} />
            <p className="hint">Footage in response is another angle on what you reported: it quotes your post, and joins its event.</p>
            <Tick name="allowCopies" on={me.allowCopies}>Let people save a copy of my footage</Tick>
            <p className="hint">A copy carries your @name, its label and a link back to your post. You can always save your own. Nobody else can save an anonymous post, or one labelled False, and switching this off stops new copies, not those already saved.</p>
          </fieldset>
          <fieldset>
            <legend className="label">Your messages</legend>
            <Tick name="readReceipts" on={me.readReceipts}>Show people when I have seen their message</Tick>
            <Tick name="showActive" on={me.showActive}>Show my activity status to the people I message</Tick>
            <p className="hint mt-1">Each works both ways: switch one off and you do not see it for other people either.</p>
          </fieldset>
          <fieldset>
            <legend className="label">What you see</legend>
            <Tick name="coverSensitive" on={me.coverSensitive}>Cover pictures and videos that show injury, violence or death until I choose to see them</Tick>
          </fieldset>
          </fieldset>
        </ActionForm>
        {/* (found by people who have their email address: lib/social/find.ts; on its own page until 5 November 2026) */}
        <ActionForm action={findableAction} submitLabel="Save" submitClassName="button button-small" className="mt-5" resetOnSuccess={false}>
          <Tick name="findable" on={Boolean(me.findableByEmail)}>Let people who have my email address find me (Search, &ldquo;People you know&rdquo;). They see your username, never your address.</Tick>
        </ActionForm>
      </Part>

      <Part id="settings-notifications" title="Notifications" icon="bell">
        <ActionForm action={notificationChoicesAction} submitLabel="Save notifications" resetOnSuccess={false}>
          <fieldset>
            <legend className="label">Tell me about</legend>
            {NOTIFICATION_CHOICES.map((choice) => (
              <Tick key={choice.key} name={`tell-${choice.key}`} on={!muted.includes(choice.key)}>{choice.label}</Tick>
            ))}
          </fieldset>
          {/* (the places they are told of, one list: their own first, then each they watch (lib/social/watch.ts). Reports from
              each, as they come, three a day at most; off unless asked for: lib/notifications/nearby.ts. The owner, 6
              November 2026: this was three ways, with Near you, watching, and a saved search's place) */}
          <fieldset className="mt-3" data-places-watched>
            <legend className="label">Places you watch</legend>
            <Tick name="nearbyAlerts" on={me.nearbyAlerts}>{me.homeLocation?.name ?? "Your place"} (your place): new reports, three a day at most</Tick>
            <label className="mt-2 flex items-center justify-between gap-3 text-sm">
              <span>How far around it</span>
              <select name="nearbyRadiusKm" defaultValue={me.nearbyRadiusKm ?? ""} className="field w-auto py-1">
                <option value="">{me.homeLocation?.name ?? "My place"} only</option>
                {NEARBY_RADII.map((km) => <option key={km} value={km}>Within {km} km</option>)}
              </select>
            </label>
            {watched.map((one) => (
              <Tick key={one.location!.id} name={`watch-${one.location!.id}`} on>{one.location!.name}: new reports, three a day at most</Tick>
            ))}
            <p className="hint mt-1">{!me.homeLocation ? "Set your place first, under Profile. " : ""}Watch another place from its own page: &ldquo;Watch this place&rdquo;. Untick one to stop.</p>
            <Tick name="coverageAlerts" on={me.coverageAlerts}>&ldquo;Anyone nearby?&rdquo;: when someone asks for an event near my place to be covered</Tick>
          </fieldset>
          <p className="hint mt-1">You are always told of a sign-in to your account, a change to it, and a moderator&apos;s decision about your post or your flag.</p>
        </ActionForm>
        {me.teen ? <p className="hint mt-3">Nothing is sent to your phone: your notifications wait in the app.</p> : <PhoneNotifications publicKey={pushPublicKey()} />}

        {/* (words they are told about: saved from Search, lib/search/saved.ts) */}
        <h3 className="mt-5 font-semibold" id="saved-searches">Saved searches</h3>
        {searches.length ? (
          <ul className="mt-2 flex flex-wrap gap-2" data-saved-searches>
            {searches.map((one) => (
              <li key={one.id}>
                <form action={removeSavedSearchAction} className="flex items-center gap-1 rounded-full border border-rule bg-raised py-0.5 pl-3 pr-1 text-sm">
                  <Link href={`/search?${new URLSearchParams({ q: one.words })}`} className="hover:underline">{one.words}{one.location ? ` in ${one.location.name}` : ""}</Link>
                  <input type="hidden" name="searchId" value={one.id} />
                  <button type="submit" className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-surface" aria-label={`Stop telling me about ${one.words}`} title="Stop">
                    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="hint mt-1">
          Search for words, then press &ldquo;Tell me about new posts for this&rdquo;: you are told of each new post they find, {SEARCH_ALERTS_PER_DAY} a day at most. Up to {SAVED_SEARCHES_MAX}. For every post from a place, watch it, above.
        </p>

        <h3 className="mt-5 font-semibold">Daily briefing</h3>
        <ActionForm action={briefingAction} submitLabel="Save" submitClassName="button button-small" className="mt-2 flex flex-wrap items-end gap-3" resetOnSuccess={false}>
          <label className="text-sm">
            <span className="block">Tell me when it is ready</span>
            <select name="briefingHour" defaultValue={me.briefingHour === null ? "" : String(me.briefingHour)} className="field w-auto py-1">
              <option value="">Never</option>
              {HOURS.map((hour) => <option key={hour} value={hour}>{String(hour).padStart(2, "0")}:00</option>)}
            </select>
          </label>
          <QuietZone saved={me.briefingZone} name="briefingZone" />
          {/* (by email too, as Nextdoor, Substack and Medium send theirs: offered only where there is a mail server to send it) */}
          {mailIsConfigured() && me.email ? (
            <label className="flex w-full items-center gap-2 text-sm">
              <input type="checkbox" name="briefingEmail" defaultChecked={me.briefingEmail} className="h-5 w-5 accent-[var(--brand)]" />
              <span>Also by email, to {me.email}</span>
            </label>
          ) : null}
        </ActionForm>
        <p className="hint mt-1">What it holds: the last day from your place and what you follow. It is on Home, too.</p>
      </Part>

      <Part id="settings-messages" title="Messages" icon="chat">
        <ActionForm action={messagesFromAction} submitLabel="Save" submitClassName={me.teen ? "hidden" : "button button-small"} resetOnSuccess={false}>
          <fieldset disabled={me.teen}>
            <legend className="label">Who may start a conversation with you?</legend>
            {MESSAGES_FROM.map((value) => (
              <label key={value} className="flex items-center gap-3 py-1.5">
                <input type="radio" name="messagesFrom" value={value} defaultChecked={me.messagesFrom === value} className={box} /> {MESSAGES_FROM_LABEL[value]}
              </label>
            ))}
          </fieldset>
          <p className="hint mt-1">A message from someone you do not follow waits as a request until you accept it.</p>
        </ActionForm>
      </Part>

      <Part id="settings-muted" title="Blocked and muted" icon="block">
        <h3 className="font-semibold">Blocked</h3>
        {blocked.length === 0 ? (
          <p className="mt-1 text-ink-soft">Nobody.</p>
        ) : (
          <ul className="mt-2 divide-y divide-rule">
            {blocked.map(({ blocked: person }) => <Person key={person.id} userId={person.id} label="Unblock" field={{ action: blockAction, name: "block", value: "no" }}>{nameOf(person)}</Person>)}
          </ul>
        )}

        <h3 className="mt-5 font-semibold">Restricted</h3>
        <p className="mt-1 text-sm">Their comments on your posts wait for your approval, and they cannot start a conversation with you. They are not told. Restrict someone from their profile.</p>
        {restricted.length ? (
          <ul className="mt-2 divide-y divide-rule">
            {restricted.map(({ restricted: person }) => <Person key={person.id} userId={person.id} label="Stop restricting" field={{ action: restrictAction, name: "restrict", value: "no" }}>{nameOf(person)}</Person>)}
          </ul>
        ) : null}

        {/* (muted: what they post, comment and repost, and whatever has a muted word in it, stays out of your feeds and
            clips and folds away in comments; they notify you of nothing; nobody is told: lib/moderation/mutes.ts) */}
        <h3 className="mt-5 font-semibold">Muted</h3>
        {mutedPeople.length === 0 ? (
          <p className="mt-1 text-ink-soft">Nobody. Mute someone from their profile.</p>
        ) : (
          <ul className="mt-2 divide-y divide-rule">
            {mutedPeople.map(({ muted: person }) => <Person key={person.id} userId={person.id} label="Unmute" field={{ action: muteAction, name: "mute", value: "no" }}>{nameOf(person)}</Person>)}
          </ul>
        )}
        <h3 className="mt-5 font-semibold">Muted words and phrases</h3>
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

      <Part id="settings-wellbeing" title="Wellbeing" icon="leaf">
        {/* (everything that helps someone take in less, or less often, in one place: the owner, 5 November 2026) */}
        <CalmToggle />
        <LessDataToggle />
        {/* (whether videos play by themselves: here since 7 November 2026, the owner, beside the two that stop them too) */}
        <AutoplayToggle />
        {/* (no numbers of likes, views or followers: kept on this device, as Instagram offers it) */}
        <HideCountsToggle />
        <h3 className="mt-5 font-semibold">Quiet hours</h3>
        <ActionForm action={quietHoursAction} submitLabel="Save quiet hours" submitClassName="button button-small" className="mt-2 space-y-2" resetOnSuccess={false}>
          <Tick name="quietHours" on={quietOn}>Nothing on my phone between</Tick>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <select name="quietFrom" defaultValue={String(me.quietFrom ?? 22)} aria-label="From" className="field w-auto py-1">
              {HOURS.map((hour) => <option key={hour} value={hour}>{String(hour).padStart(2, "0")}:00</option>)}
            </select>
            <span>and</span>
            <select name="quietTo" defaultValue={String(me.quietTo ?? 7)} aria-label="Until" className="field w-auto py-1">
              {HOURS.map((hour) => <option key={hour} value={hour}>{String(hour).padStart(2, "0")}:00</option>)}
            </select>
            <QuietZone saved={me.quietZone} />
          </div>
          <p className="hint">Notifications still wait in the app. An emergency contact&apos;s alert always comes through.</p>
        </ActionForm>
        <h3 className="mt-5 font-semibold">Time in the app</h3>
        <WellbeingSettings />
        {teenLimits ? (
          <p className="mt-3 text-sm" data-teen-limits>
            Your limits, set with {teenLimits.parent ? teenLimits.parent.displayName || `@${teenLimits.parent.username}` : "your parent"}:{" "}
            {[
              teenLimits.dailyMinutes ? `${teenLimits.dailyMinutes} minutes a day` : null,
              teenLimits.weeklyMinutes ? `${teenLimits.weeklyMinutes} minutes a week` : null,
              teenLimits.allowedFrom !== null && teenLimits.allowedTo !== null ? `from ${String(teenLimits.allowedFrom).padStart(2, "0")}:00 to ${String(teenLimits.allowedTo).padStart(2, "0")}:00` : null,
            ].filter(Boolean).join(", ") || "no limits yet"}.
          </p>
        ) : null}
        <p className="hint mt-3">To hear reports read aloud, press Listen on Home; a long report offers Reading mode.</p>
      </Part>

      <Part id="settings-look" title="Appearance" icon="sun">
        <div className="flex items-center justify-between gap-3">
          <span>Light or dark</span>
          <ThemeToggle />
        </div>
        <HapticsToggle />
        {/* (the app's words: lib/site/i18n.ts; kept with the account) */}
        <div className="mt-3">
          <LanguageChoice chosen={isLang(me.language) ? me.language : null} />
          <p className="hint mt-1">{(await serverT())("The app's words are shown in it. Posts stay in the language they were written in, and can be translated one at a time.")}</p>
        </div>
        <DeviceSettings />
        <p className="hint mt-1">Kept on this device only.</p>
      </Part>

      <Part id="settings-account" title="Account" icon="key">
        <p>
          Signed in as <span className="font-semibold">{me.email}</span>
        </p>
        <p className="hint mt-1">Only you see this. Your email signs you in and is never shown to anyone else.</p>
        {/* (signing out of this phone is on the You screen, which knows the other accounts on it; everywhere, under Safety) */}

        <h3 className="mt-5 font-semibold">Your data</h3>
        <p className="mt-2" data-acts>
          <a href="/api/account/export" download className="button button-small">Download your data</a>
        </p>
        <p className="hint mt-1">One file with everything WePeop holds about you. <Link href="/privacy#rights" className="link">Privacy Policy</Link></p>

        {/* (a break, with nothing deleted: lib/accounts/pause.ts) */}
        {me.pausedAt ? (
          <div className="mt-5 rounded-2xl bg-surface p-4" data-paused>
            <p className="font-semibold">Your account is paused.</p>
            <p className="mt-1 text-sm">Your profile and posts are out of sight, and you cannot post, until you come back.</p>
            <form action={unpauseAccountAction} data-acts>
              <button type="submit" className="button button-primary mt-3">Come back</button>
            </form>
          </div>
        ) : (
          <details className="mt-5">
            <summary className="link cursor-pointer">Pause your account</summary>
            <div className="mt-3 rounded-2xl bg-surface p-4">
              <ActionForm action={pauseAccountAction} submitLabel="Pause my account" submitClassName="button" resetOnSuccess={false}>
                <p className="text-sm">
                  A break, with nothing deleted. While it is paused, your profile says only that it is paused, nobody finds you in a search, and your posts are out of sight; your replies stay in their threads. You are signed out on this device. Sign in again whenever you want, and everything is back as you left it.
                </p>
              </ActionForm>
            </div>
          </details>
        )}

        <details className="mt-5">
          <summary className="link cursor-pointer">Delete your account</summary>
          <div className="mt-3 rounded-2xl bg-surface p-4">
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
