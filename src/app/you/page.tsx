// "You": the app's account screen. Near its top, for someone signed in, the panic button (two taps from anywhere: the
// owner's spec, 29 October 2026, "Make the most important safety options reachable in two taps or fewer") and the way
// to the Safety settings.
//
// The rest: in the installed app there is no website footer and no drop-down account menu;
// what they hold is here, as a list to tap: your profile and settings, how the site works, the rules, the policies,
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

const ROW = "flex min-h-14 items-center justify-between gap-3 px-4 hover:bg-surface";

function Chevron() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-ink-soft" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

function Row({ href, children, count = 0 }: { href: string; children: React.ReactNode; count?: number }) {
  return (
    <li>
      <Link href={href} className={ROW}>
        <span>{children}</span>
        <span className="flex items-center gap-2">
          {count ? <span className="min-w-6 rounded-full bg-brand px-1.5 text-center text-xs font-bold leading-6 text-on-brand">{count > 99 ? "99+" : count}</span> : null}
          <Chevron />
        </span>
      </Link>
    </li>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6" aria-label={title}>
      <h2 className="kicker px-1">{title}</h2>
      <ul className="card mt-2 divide-y divide-rule overflow-hidden">{children}</ul>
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
        <Link href={`/u/${viewer.username}`} className="card flex items-center gap-4 p-4 hover:border-rule-strong">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-brand bg-raised text-xl font-bold text-brand-ink" aria-hidden="true">
            {viewer.avatarId ? <Avatar person={viewer} size={48} /> : (viewer.displayName || viewer.username).slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-lg font-semibold">{viewer.displayName || `@${viewer.username}`}</span>
            <span className="block truncate text-sm text-ink-soft">@{viewer.username} · your profile</span>
          </span>
          <Chevron />
        </Link>
      ) : (
        <div className="card p-5">
          <p className="text-lg font-semibold">You are not signed in</p>
          <p className="mt-1 text-ink-soft">Sign in to report what happens where you live, reply, and follow people and places.</p>
        </div>
      )}

      {viewer || others.length ? (
        <Group title="Accounts on this phone">
          {others.map((account) => (
            <li key={account.userId}>
              <SwitchAccount userId={account.userId} className={`${ROW} w-full text-left`}>
                <span className="flex min-w-0 items-center gap-3">
                  <InlineAvatar person={account} size={28} />
                  <span className="truncate">{account.displayName ? <>{account.displayName} <span className="text-ink-soft">@{account.username}</span></> : `@${account.username}`}</span>
                </span>
                <span className="shrink-0 text-sm font-semibold text-brand-ink">{viewer ? "Switch" : "Continue"}</span>
              </SwitchAccount>
            </li>
          ))}
          {viewer && others.length + 1 < ACCOUNTS_MAX ? (
            <li>
              <AddAccount className={`${ROW} w-full text-left`}>
                <span>Add another account</span>
                <Chevron />
              </AddAccount>
            </li>
          ) : null}
        </Group>
      ) : null}

      {viewer && panicChoices ? (
        <section className="mt-6" aria-labelledby="you-safety">
          <h2 id="you-safety" className="kicker px-1">Safety</h2>
          <div className="card mt-2 p-4">
            <PanicButton does={panicDoes(panicChoices, contacts)} />
            {/* (a timer while reporting: if it runs out, their emergency contacts are told; lib/safety/check-in.ts) */}
            <div className="mt-4 border-t border-rule pt-3" data-check-in>
              {timer ? (
                <form action={checkInAction} className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm">Check in before <CheckInTime at={timer.dueAt.toISOString()} />, or your emergency contacts are told.</p>
                  <button type="submit" className="button button-small button-primary">I&apos;m safe</button>
                </form>
              ) : (
                <ActionForm action={startCheckInAction} submitLabel="Start the timer" submitClassName="button button-small" className="space-y-2">
                  <label className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-semibold">Check-in timer</span>
                    <select name="minutes" defaultValue="60" className="field w-auto py-1">
                      {CHECK_IN_MINUTES.map((minutes) => <option key={minutes} value={minutes}>{minutes < 60 ? `${minutes} minutes` : `${minutes / 60} hour${minutes === 60 ? "" : "s"}`}</option>)}
                    </select>
                  </label>
                  <input name="note" maxLength={CHECK_IN_NOTE_MAX} aria-label="Where you are going (optional)" placeholder="Where you are going (optional): your contacts see this" className="field" />
                  <p className="hint">If you do not check in by then, your emergency contacts on Prosophic are told.</p>
                </ActionForm>
              )}
            </div>
            <Link href="/settings#settings-safety" className="mt-3 flex min-h-11 items-center justify-between gap-3 font-semibold">
              <span>Safety settings: emergency contacts, app lock, anonymous posting, Limits</span>
              <Chevron />
            </Link>
          </div>
        </section>
      ) : null}

      {viewer ? (
        <Group title="Yours">
          <Row href="/saved">Saved posts</Row>
          {scheduled ? <Row href="/you/scheduled" count={scheduled}>Scheduled posts</Row> : null}
          <Row href="/settings">Settings</Row>
          {/* (the page's own name: "Saved" is Saved posts, one row up) */}
          <Row href="/outbox">On this device</Row>
          {/* (the app's address, to whoever they choose: the phone's share sheet, or the link to copy) */}
          <li className="flex min-h-14 items-center justify-between gap-3 pl-4 pr-2">
            <span>Invite friends</span>
            <ShareButton path="/app" title="Prosophic" text="Join me on Prosophic, where every claim carries its evidence." label="Invite" />
          </li>
          {viewer.role === "MODERATOR" || viewer.role === "ADMIN" ? <Row href="/moderation">Moderation</Row> : null}
          {verifies ? <Row href="/verify">Verification queue</Row> : null}
          {/* ("Anyone nearby?": the events people asked to be covered) */}
          <Row href="/board">Coverage requests</Row>
          {/* (lib/social: groups, one's broadcast channel, friends from one's contacts) */}
          <Row href="/communities">Communities</Row>
          <Row href="/you/channel">Your channel</Row>
          <Row href="/you/team">Team</Row>
          <Row href="/you/find-friends">Find friends</Row>
          <Row href="/briefing">Daily briefing</Row>
          <Row href="/you/history">Watch history</Row>
          <Row href="/good-news">Good news</Row>
          {viewer.role === "ADMIN" ? <Row href="/feedback/inbox" count={feedback}>Feedback inbox</Row> : null}
        </Group>
      ) : null}

      {/* (signed in, light or dark is in Settings, with the rest of how the app looks; it is said once) */}
      {viewer ? null : (
        <Group title="Appearance">
          <li className="flex min-h-14 items-center justify-between gap-3 pl-4 pr-2">
            <span>Light or dark</span>
            <ThemeToggle />
          </li>
        </Group>
      )}

      <Group title="About Prosophic">
        <Row href="/how-it-works">How it works</Row>
        <Row href="/rules">Rules</Row>
        <Row href="/learn">How to report</Row>
        <Row href="/flags">Public record</Row>
        <Row href="/transparency">Transparency report</Row>
        <Row href="/feedback">Give feedback</Row>
      </Group>

      <Group title="Legal">
        <Row href="/terms">Terms of Service</Row>
        <Row href="/privacy">Privacy Policy</Row>
        <Row href="/cookies">Cookie Policy</Row>
        <li>
          <a href={`mailto:${CONTACT_EMAIL}`} className={ROW}>
            <span>Contact</span>
            <Chevron />
          </a>
        </li>
      </Group>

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
