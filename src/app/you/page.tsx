// "You": the app's account screen, a list to tap as a phone app's is (the owner, 31 October 2026: the look of the apps
// people know). Near its top, for someone signed in, the panic button (two taps from anywhere: the owner's spec, 29
// October 2026, "Make the most important safety options reachable in two taps or fewer") and the way to the Safety
// settings.
//
// The rest: in the installed app there is no website footer and no drop-down account menu;
// what they hold is here: your profile and settings, how the site works, the rules, the policies,
// and signing out (and light or dark for someone signed out, who has no Settings). (Messages, notifications and search are not listed: they are in the top bar of every
// screen.) It works in a browser too, but nothing there leads to it.
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";

import { signOut } from "@/auth";
import { Avatar, InlineAvatar } from "@/components/people/avatar";
import { AddAccount, SignOutPhone, SwitchAccount } from "@/components/accounts/phone-accounts";
import { ShareButton } from "@/components/posts/share-button";
import { PanicButton } from "@/components/safety/panic-button";
import { panicDoes } from "@/lib/safety/panic";
import { checkInAction, startCheckInAction } from "@/app/actions";
import { CheckInTime } from "@/components/safety/check-in-time";
import { ActionForm } from "@/components/shell/action-form";
import { Chevron, RowIcon, type RowIconName } from "@/components/shell/row-icon";
import { CHECK_IN_MINUTES, CHECK_IN_NOTE_MAX, runningCheckIn } from "@/lib/safety/check-in";
import { ThemeToggle } from "@/components/settings/theme-toggle";
import { ACCOUNTS_COOKIE, ACCOUNTS_MAX, keptAccounts, tokensIn } from "@/lib/accounts/on-this-phone";
import { db } from "@/lib/db";
import { newFeedbackCount } from "@/lib/site/feedback";
import { getViewer } from "@/lib/accounts/session";
import { viewerVerifies } from "@/lib/posts/verification";
import { CONTACT_EMAIL } from "@/lib/site";

export const metadata: Metadata = { title: "You" };
export const dynamic = "force-dynamic";

const ROW = "-mx-4 flex min-h-14 items-center gap-3.5 px-4 hover:bg-surface";
/** (a button, which unlike a link is only as wide as it is told) */
const BUTTON_ROW = `${ROW} w-[calc(100%+2rem)] text-left`;

/** `count`: how many there are, in plain figures. `waiting`: how many are new, as the Inbox's tab shows it. */
function Row({ href, icon, children, count = 0, waiting = 0 }: { href: string; icon: RowIconName; children: React.ReactNode; count?: number; waiting?: number }) {
  return (
    <li>
      <Link href={href} className={ROW}>
        <RowIcon name={icon} />
        <span className="min-w-0 flex-1">{children}</span>
        {count ? <span className="text-sm text-ink-soft">{count}</span> : null}
        {waiting ? <span className="min-w-5 rounded-full bg-[var(--breaking)] px-1.5 text-center text-xs font-bold leading-5 text-paper">{waiting > 99 ? "99+" : waiting}</span> : null}
        <Chevron />
      </Link>
    </li>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-3 border-t border-rule pt-3" aria-label={title}>
      <h2 className="kicker">{title}</h2>
      <ul className="mt-1">{children}</ul>
    </section>
  );
}

export default async function YouPage() {
  const viewer = await getViewer();
  const feedback = viewer ? await newFeedbackCount(viewer) : 0;
  // (shown once there is one: scheduling is offered where a post is published)
  const scheduled = viewer ? await db.scheduledPost.count({ where: { authorId: viewer.id } }) : 0;
  // (a verifier's queue of posts to label and appeals to decide: lib/posts/verification.ts)
  const verifies = await viewerVerifies(viewer);
  // (the other accounts signed in on this phone: lib/accounts/on-this-phone.ts)
  const others = await keptAccounts(tokensIn((await cookies()).get(ACCOUNTS_COOKIE)?.value), viewer?.id ?? null);
  // (what their panic button does, said under it: lib/safety/panic.ts)
  const timer = viewer ? await runningCheckIn(viewer.id) : null;
  const [panicChoices, contacts] = viewer
    ? await Promise.all([db.user.findUnique({ where: { id: viewer.id }, select: { panicHide: true, panicTell: true, panicSignOut: true } }), db.emergencyContact.count({ where: { userId: viewer.id } })])
    : [null, 0];

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="sr-only">You</h1>
      {viewer ? (
        <Link href={`/u/${viewer.username}`} className="-mx-4 flex items-center gap-4 px-4 py-2 hover:bg-surface">
          <Avatar person={viewer} size={60} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-lg font-semibold">{viewer.displayName || `@${viewer.username}`}</span>
            <span className="block truncate text-sm text-ink-soft">@{viewer.username} · your profile</span>
          </span>
          <Chevron />
        </Link>
      ) : (
        <div className="py-2">
          <p className="text-lg font-semibold">You are not signed in</p>
          <p className="mt-1 text-ink-soft">Sign in to report what happens where you live, reply, and follow people and places.</p>
        </div>
      )}

      {viewer && panicChoices ? (
        <section className="mt-3 border-t border-rule pt-3" aria-labelledby="you-safety">
          <h2 id="you-safety" className="kicker">Safety</h2>
          <div className="mt-2">
            <PanicButton does={panicDoes(panicChoices, contacts)} />
          </div>
          {/* (a timer while reporting: if it runs out, their emergency contacts are told; lib/safety/check-in.ts) */}
          <details className="group mt-1" open={Boolean(timer)} data-check-in>
            <summary className={`${ROW} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
              <RowIcon name="clock" />
              <span className="min-w-0 flex-1">Check-in timer</span>
              <Chevron className="transition-transform group-open:rotate-90" />
            </summary>
            <div className="pb-3 pt-1">
              {timer ? (
                <form action={checkInAction} className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm">Check in before <CheckInTime at={timer.dueAt.toISOString()} />, or your emergency contacts are told.</p>
                  <button type="submit" className="button button-small button-primary">I&apos;m safe</button>
                </form>
              ) : (
                <ActionForm action={startCheckInAction} submitLabel="Start the timer" submitClassName="button button-small" className="space-y-2">
                  <label className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>How long</span>
                    <select name="minutes" defaultValue="60" className="field w-auto py-1">
                      {CHECK_IN_MINUTES.map((minutes) => <option key={minutes} value={minutes}>{minutes < 60 ? `${minutes} minutes` : `${minutes / 60} hour${minutes === 60 ? "" : "s"}`}</option>)}
                    </select>
                  </label>
                  <input name="note" maxLength={CHECK_IN_NOTE_MAX} aria-label="Where you are going (optional)" placeholder="Where you are going (optional): your contacts see this" className="field" />
                  <p className="hint">If you do not check in by then, your emergency contacts on Prosophic are told.</p>
                </ActionForm>
              )}
            </div>
          </details>
          <ul>
            <Row href="/settings#settings-safety" icon="shield">Safety settings</Row>
          </ul>
        </section>
      ) : null}

      {viewer ? (
        <>
          <Group title="Yours">
            <Row href="/settings" icon="gear">Settings</Row>
            <Row href="/saved" icon="bookmark">Saved posts</Row>
            {scheduled ? <Row href="/you/scheduled" icon="clock" count={scheduled}>Scheduled posts</Row> : null}
            {/* (the page's own name: "Saved" is Saved posts, one row up) */}
            <Row href="/outbox" icon="phone">On this device</Row>
            <Row href="/you/history" icon="eye">Watch history</Row>
            <Row href="/briefing" icon="sun">Daily briefing</Row>
            <Row href="/good-news" icon="heart">Good news</Row>
          </Group>

          <Group title="Reporting">
            {/* ("Anyone nearby?": the events people asked to be covered) */}
            <Row href="/board" icon="camera">Coverage requests</Row>
            <Row href="/you/channel" icon="channel">Your channel</Row>
            <Row href="/you/team" icon="star">Team</Row>
            {verifies ? <Row href="/verify" icon="check">Verification queue</Row> : null}
            {viewer.role === "MODERATOR" || viewer.role === "ADMIN" ? <Row href="/moderation" icon="alert">Moderation</Row> : null}
            {viewer.role === "ADMIN" ? <Row href="/feedback/inbox" icon="mail" waiting={feedback}>Feedback inbox</Row> : null}
          </Group>

          <Group title="People">
            {/* (a teen's parent, or the teens someone supervises: lib/accounts/teens.ts) */}
            <Row href="/you/family" icon="person">Family</Row>
            <Row href="/communities" icon="people">Communities</Row>
            <Row href="/you/find-friends" icon="friends">Find friends</Row>
            {/* (the app's address, to whoever they choose: the phone's share sheet, or the link to copy) */}
            <li className="-mx-4 flex min-h-14 items-center gap-3.5 pl-4 pr-2">
              <RowIcon name="send" />
              <span className="min-w-0 flex-1">Invite friends</span>
              <ShareButton path="/app" title="Prosophic" text="Join me on Prosophic, where every claim carries its evidence." label="Invite" />
            </li>
          </Group>
        </>
      ) : null}

      {/* (signed in, light or dark is in Settings, with the rest of how the app looks; it is said once) */}
      {viewer ? null : (
        <Group title="Appearance">
          <li className="-mx-4 flex min-h-14 items-center gap-3.5 pl-4 pr-2">
            <RowIcon name="moon" />
            <span className="min-w-0 flex-1">Light or dark</span>
            <ThemeToggle />
          </li>
        </Group>
      )}

      <Group title="About Prosophic">
        <Row href="/how-it-works" icon="question">How it works</Row>
        <Row href="/rules" icon="list">Rules</Row>
        <Row href="/learn" icon="book">How to report</Row>
        <Row href="/flags" icon="flag">Public record</Row>
        <Row href="/transparency" icon="chart">Transparency report</Row>
        <Row href="/feedback" icon="chat">Give feedback</Row>
      </Group>

      <Group title="Legal">
        <Row href="/terms" icon="document">Terms of Service</Row>
        <Row href="/privacy" icon="lock">Privacy Policy</Row>
        <Row href="/cookies" icon="cookie">Cookie Policy</Row>
        <li>
          <a href={`mailto:${CONTACT_EMAIL}`} className={ROW}>
            <RowIcon name="mail" />
            <span className="min-w-0 flex-1">Contact</span>
            <Chevron />
          </a>
        </li>
      </Group>

      {viewer || others.length ? (
        <Group title="Accounts on this phone">
          {others.map((account) => (
            <li key={account.userId}>
              <SwitchAccount userId={account.userId} className={BUTTON_ROW}>
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  <InlineAvatar person={account} size={28} />
                  <span className="truncate">{account.displayName ? <>{account.displayName} <span className="text-ink-soft">@{account.username}</span></> : `@${account.username}`}</span>
                </span>
                <span className="shrink-0 text-sm font-semibold text-brand-ink">{viewer ? "Switch" : "Continue"}</span>
              </SwitchAccount>
            </li>
          ))}
          {viewer && others.length + 1 < ACCOUNTS_MAX ? (
            <li>
              <AddAccount className={BUTTON_ROW}>
                <RowIcon name="person" />
                <span className="min-w-0 flex-1">Add another account</span>
                <Chevron />
              </AddAccount>
            </li>
          ) : null}
        </Group>
      ) : null}
      {viewer ? (
        <form
          className="mt-6"
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/" });
          }}
        >
          <button type="submit" className="button w-full">{others.length ? `Sign out of @${viewer.username}` : "Sign out"}</button>
        </form>
      ) : null}
      {others.length ? <SignOutPhone className="button button-quiet mt-3 w-full">Sign out of every account on this phone</SignOutPhone> : null}
      <p className="mt-6 text-center text-sm text-ink-soft">Reach is earned by evidence.</p>
    </div>
  );
}
