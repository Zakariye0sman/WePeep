// A person's profile: who they say they are (a pseudonym is fine), and their record -- what has become of the claims
// they made. The record is counts, taken from the database as it stands; it is not a score and nobody is ranked by it.
//
// Since 15 October 2026 (the owner's list of what other platforms have): a cover picture across the top, a link of
// their own, how many follow them and how many people and places they follow (each a list, unless they keep the lists
// to themselves), and three tabs: their posts (the one they pinned first), their clips (a grid, with how often each was
// watched), and what they reposted.
//
// Since 29 October 2026 (the owner's spec: "make trust information as visible as follower counts"): the kind of
// reporter they say they are, beside whether WePeop confirmed who they are; a row of Reports, Followers, Accuracy
// and Corroborations; a trust card (member since, reports verified, corrections, posts a moderator took down, the
// topics they cover, the evidence record); badges for what was done well, never for streaks (lib/accounts/record.ts);
// and the tabs Articles (longer written reports) and Events (the event pages they reported on). "Corroborated", the
// reports they said they saw, is shown to them alone: who witnessed what is not put on show (a witness can be at risk).
// Their own profile has their dashboard and their drafts.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";

import { bellAction, blockAction, restrictAction, sendTipAction, showPostAction, unpauseAccountAction } from "@/app/actions";
import { aboutLines } from "@/lib/accounts/about";
import { ActionForm } from "@/components/shell/action-form";
import { TIP_CONTACT_MAX, TIP_MAX, TIP_MIN, takesTips } from "@/lib/accounts/tips";
import { Avatar } from "@/components/people/avatar";
import { StatusBadge } from "@/components/claims/badge";
import { FollowButton } from "@/components/people/follow-button";
import { MuteButton } from "@/components/people/mute-button";
import { PostList } from "@/components/posts/post-card";
import { ShareButton } from "@/components/posts/share-button";
import { VerifiedMark } from "@/components/people/verified-mark";
import type { ClaimStatus } from "@/lib/claims/status";
import { db } from "@/lib/db";
import { LONG_READ_FROM, dayOnly, excerpt, plural, timeAgo, viewsWord } from "@/lib/site/format";
import { CLIP_GRID, PAGE_SIZE, cardOf, cardSelect, profileClips, profilePosts, profileReposts, trackRecord, type PostCard } from "@/lib/posts/queries";
import { followCounts } from "@/lib/accounts/profile";
import { savedAmong } from "@/lib/posts/saves";
import { getViewer } from "@/lib/accounts/session";
import { shareMeta, siteBase } from "@/lib/site/share";
import { hostOf } from "@/lib/site/text";
import { REPORTER_TYPE_WORDS, articleIds, eventsReportedOn, reporterRecord } from "@/lib/accounts/record";
import { hideWhoAndWhere } from "@/lib/posts/anonymous";
import { hiddenPosts } from "@/lib/posts/hidden";
import { domainProved } from "@/lib/accounts/domain";

export const dynamic = "force-dynamic";

const ORDER: ClaimStatus[] = ["CORROBORATED", "SUPPORTED", "DISPUTED", "CONTRADICTED", "UNSUPPORTED"];
const TABS = [
  { key: "posts", label: "Posts" },
  { key: "clips", label: "Clips" },
  { key: "articles", label: "Articles" },
  { key: "events", label: "Events" },
  { key: "reposts", label: "Reposts" },
  { key: "corroborated", label: "Corroborated", own: true },
  // (posts they took out of everyone's sight, to show again when it is safe: lib/posts/hidden.ts)
  { key: "hidden", label: "Hidden", own: true },
] as const;
type Tab = (typeof TABS)[number]["key"];

export async function generateMetadata({ params }: PageProps<"/u/[username]">): Promise<Metadata> {
  const { username } = await params;
  const name = decodeURIComponent(username);
  const person = await db.user.findUnique({ where: { username: name }, select: { username: true, displayName: true, bio: true, avatarId: true, pausedAt: true } });
  // (a paused account's name, bio and picture are not sent with a link to it either: lib/accounts/pause.ts)
  if (!person?.username || person.pausedAt) return { title: `@${name}` };
  // (the page's title, and the app's bar, say the username; a link to it shown in another app says the name too)
  return {
    ...shareMeta({
      title: person.displayName ? `${person.displayName} (@${person.username})` : `@${person.username}`,
      description: person.bio || undefined,
      picture: person.avatarId ? `/media/${person.avatarId}/small` : null,
    }),
    title: `@${person.username}`,
  };
}

/** One of the figures beside a person's picture. */
function Figure({ count, word, href }: { count: number; word: string; href?: string }) {
  const inside = (
    <>
      <strong className="block text-lg font-bold leading-tight">{count}</strong>
      <span className="text-[0.8125rem] text-ink-soft">{word}</span>
    </>
  );
  return href ? <Link href={href} className="block hover:opacity-80">{inside}</Link> : <div>{inside}</div>;
}

export default async function ProfilePage({ params, searchParams }: PageProps<"/u/[username]">) {
  const { username } = await params;
  const query = await searchParams;
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const page = Math.max(0, Number(one(query.page)) || 0);
  const asked = TABS.find((option) => option.key === one(query.tab));
  const person = await db.user.findUnique({
    where: { username: decodeURIComponent(username).toLowerCase() },
    select: { id: true, username: true, displayName: true, bio: true, role: true, createdAt: true, pausedAt: true, domainVerified: true, pronouns: true, verifiedAt: true, nameChanges: true, nameChangedAt: true, avatarId: true, coverId: true, website: true, pinnedPostId: true, showPlace: true, showFollows: true, verifiedAs: true, officialAs: true, reporterType: true, homeLocation: { select: { slug: true, name: true } } },
  });
  if (!person || !person.username) notFound();
  const viewer = await getViewer();
  const now = new Date();
  const own = viewer?.id === person.id;
  // (paused, Settings, Account: nothing of theirs is shown until they come back, lib/accounts/pause.ts)
  if (person.pausedAt && !own) {
    return (
      <div className="max-w-3xl">
        <h1 className="headline text-2xl">@{person.username}</h1>
        <p className="card mt-4 p-4" data-paused>This account is paused. What they posted will be back when they are.</p>
      </div>
    );
  }
  // ("Corroborated" is theirs alone to see)
  const tab: Tab = asked && (!("own" in asked) || own) ? asked.key : "posts";
  const [record, reporter, counts, follow, block, mute, restricted, lists] = await Promise.all([
    trackRecord(person.id),
    reporterRecord(person.id),
    followCounts(person.id),
    viewer && !own ? db.follow.findFirst({ where: { followerId: viewer.id, userId: person.id }, select: { id: true, alerts: true } }) : null,
    viewer && !own ? db.block.findUnique({ where: { blockerId_blockedId: { blockerId: viewer.id, blockedId: person.id } }, select: { blockerId: true } }) : null,
    viewer && !own ? db.mute.findUnique({ where: { muterId_mutedId: { muterId: viewer.id, mutedId: person.id } }, select: { mutedId: true } }) : null,
    // (restricted: their comments on your posts wait for your approval; they cannot start a conversation with you: lib/safety/comments.ts)
    viewer && !own ? db.restrict.findUnique({ where: { restricterId_restrictedId: { restricterId: viewer.id, restrictedId: person.id } }, select: { restrictedId: true } }) : null,
    // (the lists of people they made, public ones to anyone: lib/social/lists.ts)
    db.list.count({ where: { ownerId: person.id, ...(own ? {} : { public: true }) } }),
  ]);
  // what the tab shows
  let cards: PostCard[] = [];
  let pinned: PostCard | null = null;
  let clips: Awaited<ReturnType<typeof profileClips>> = [];
  let events: Awaited<ReturnType<typeof eventsReportedOn>> = [];
  let hidden: Awaited<ReturnType<typeof hiddenPosts>> = [];
  let more = false;
  if (tab === "events") {
    events = await eventsReportedOn(person.id, 30, own);
  } else if (tab === "hidden") {
    hidden = await hiddenPosts(person.id, 100);
  } else if (tab === "articles") {
    const ids = await articleIds(person.id, LONG_READ_FROM, PAGE_SIZE + 1, page * PAGE_SIZE, own);
    more = ids.length > PAGE_SIZE;
    const found = await db.post.findMany({ where: { id: { in: ids.slice(0, PAGE_SIZE) } }, select: cardSelect });
    cards = ids.slice(0, PAGE_SIZE).map((id) => found.find((card) => card.id === id)).filter((card): card is PostCard => Boolean(card));
  } else if (tab === "corroborated") {
    const said = await db.vote.findMany({
      where: { userId: person.id, kind: "CORROBORATE", post: { removedAt: null } },
      orderBy: { createdAt: "desc" },
      skip: page * PAGE_SIZE,
      take: PAGE_SIZE + 1,
      select: { post: { select: cardSelect } },
    });
    more = said.length > PAGE_SIZE;
    cards = said.slice(0, PAGE_SIZE).flatMap((one) => (one.post ? [one.post] : []));
  } else if (tab === "clips") {
    const found = await profileClips(person.id, page, own);
    clips = found.slice(0, CLIP_GRID);
    more = found.length > CLIP_GRID;
  } else {
    const found = tab === "reposts" ? await profileReposts(person.id, page) : await profilePosts(person.id, page, own);
    more = found.length > PAGE_SIZE;
    cards = found.slice(0, PAGE_SIZE);
    if (tab === "posts" && person.pinnedPostId) {
      // (the post they pinned comes first, on the first page, and is not listed again below it)
      pinned = page === 0 ? await cardOf(person.pinnedPostId, person.id) : null;
      cards = cards.filter((card) => card.id !== person.pinnedPostId);
      if (pinned) cards = [pinned, ...cards];
    }
  }
  // (anonymous posts among them show nobody in particular, a place still held back is not said: lib/posts/anonymous.ts)
  cards = hideWhoAndWhere(cards, viewer?.id, now);
  const saved = await savedAmong(viewer?.id, cards.map((card) => card.id));
  // (their place is on their profile only if they chose to show it; they always see it themselves)
  const place = person.showPlace || own ? person.homeLocation : null;
  const here = `/u/${person.username}`;
  // (one's own profile: a code to scan, that opens it on another phone; the owner's list: "A QR code to share your profile")
  const code = own ? await QRCode.toString(new URL(here, siteBase()).toString(), { type: "svg", margin: 2, errorCorrectionLevel: "M" }) : null;
  const listsShown = person.showFollows || own;
  const tabHref = (to: Tab, toPage = 0) => `${here}${to === "posts" && !toPage ? "" : `?${new URLSearchParams({ ...(to === "posts" ? {} : { tab: to }), ...(toPage ? { page: String(toPage) } : {}) })}`}`;

  return (
    <div className="max-w-3xl">
      {person.pausedAt ? (
        <form action={unpauseAccountAction} className="card mb-4 flex flex-wrap items-center justify-between gap-3 p-4" data-paused>
          <span>Your account is paused: only you see this profile, and your posts are out of sight.</span>
          <button type="submit" className="button button-small button-primary">Come back</button>
        </form>
      ) : null}
      {person.coverId ? (
        // eslint-disable-next-line @next/next/no-img-element -- an uploaded picture served by this site, stripped of its hidden details
        <img src={`/media/${person.coverId}`} alt="" className="mb-4 aspect-[3/1] w-full rounded-xl border border-rule object-cover app:-mx-4 app:-mt-5 app:w-[calc(100%+2rem)] app:max-w-none app:rounded-none app:border-x-0 app:border-t-0" />
      ) : null}
      <div className="flex items-center gap-5">
          <Avatar person={person} size={84} />
          <div className="grid min-w-0 flex-1 grid-cols-3 text-center">
            {/* (how many is always shown; who, unless they keep the lists to themselves) */}
            <Figure count={reporter.reports} word={reporter.reports === 1 ? "report" : "reports"} />
            <Figure count={counts.followers} word={counts.followers === 1 ? "follower" : "followers"} href={listsShown ? `${here}/follows?tab=followers` : undefined} />
            <Figure count={counts.following} word="following" href={listsShown ? `${here}/follows?tab=following` : undefined} />
          </div>
      </div>
      <div className="mt-3 min-w-0">
            {/* (a long name with no spaces in it goes onto a second line, not off the side of a phone) */}
            <h1 className="headline break-words text-lg">
              {person.displayName || `@${person.username}`}
              {person.verifiedAs ? <VerifiedMark as={person.verifiedAs} className="h-5 w-5 text-brand" /> : null}
            </h1>
            {/* (as they write them: lib/accounts/about.ts) */}
            {person.pronouns ? <p className="text-sm text-ink-soft" data-pronouns>{person.pronouns}</p> : null}
            {/* (what WePeop confirmed the account to be: lib/accounts/verified.ts) */}
            {person.verifiedAs ? <p className="text-sm font-semibold text-brand-ink" data-verified-as>Verified: {person.verifiedAs}</p> : null}
            {person.officialAs ? <p className="text-sm font-semibold text-brand-ink" data-official>Official: {person.officialAs}</p> : null}
            {/* (the kind of reporter they say they are: beside, never instead of, whether WePeop confirmed who they are) */}
            {person.reporterType ? (
              <p className="text-sm" data-reporter-type title={person.verifiedAs ? undefined : "As they describe themselves: WePeop has not confirmed it."}>
                {REPORTER_TYPE_WORDS[person.reporterType]}
                {person.verifiedAs ? null : <span className="text-ink-soft"> (as they say)</span>}
              </p>
            ) : null}
            <p className="text-ink-soft">
              @{person.username}
              {person.role !== "USER" ? ` · ${person.role === "ADMIN" ? "Administrator" : "Moderator"}` : ""} · joined {dayOnly(person.createdAt)}
            </p>
            {place ? (
              <p className="text-sm text-ink-soft">
                Reports from <Link href={`/discover/${place.slug}`} className="link">{place.name}</Link>
              </p>
            ) : null}
      </div>
      {person.bio ? <p className="mt-3 whitespace-pre-wrap">{person.bio}</p> : null}
      {/* (what can be known about who is behind it, each saying who vouches for it: lib/accounts/about.ts) */}
      <details className="mt-2 text-sm" data-about>
        <summary className="link w-fit cursor-pointer">About this account</summary>
        <ul className="mt-2 space-y-1 text-ink-soft">
          {aboutLines(person).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </details>
        {own ? (
          // (your own profile: changing your name, a line about you, your place, and the rest is on the Settings screen;
          // how your reports are doing, and what is kept on this phone to finish)
          <div className="mt-3 flex items-center gap-1.5 [&>a]:min-w-0 [&>a]:flex-1 [&>a]:px-2">
            <Link href="/settings" className="button button-small" data-acts>Settings</Link>
            {/* (no counts of views for a teen's account to chase: lib/accounts/teens.ts) */}
            {viewer?.teen ? null : <Link href="/you/dashboard" className="button button-small" data-acts>Dashboard</Link>}
            <Link href="/outbox" className="button button-small" data-acts>Drafts</Link>
            <ShareButton look="icon" path={here} title={person.displayName || `@${person.username}`} />
            {code ? (
              <details className="relative" data-acts>
                <summary className="action cursor-pointer list-none" aria-label="QR code" title="QR code">
                  <svg viewBox="0 0 24 24" className="h-[1.375rem] w-[1.375rem]" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><path d="M14 14h2.5v2.5M20.5 14v6.5H14" /></svg>
                </summary>
                <div className="absolute right-0 z-10 mt-2 w-56 rounded-2xl bg-surface p-3 shadow-lg">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a picture drawn here from this profile's own address */}
                  <img src={`data:image/svg+xml;utf8,${encodeURIComponent(code)}`} alt="A code that opens your profile on another phone" width={200} height={200} className="h-auto w-full rounded border border-rule bg-white" />
                  <p className="hint mt-2">Scan it with a phone&apos;s camera to open your profile.</p>
                </div>
              </details>
            ) : null}
          </div>
        ) : (
          <div className="mt-3 flex items-center gap-2 [&>a]:flex-1 [&>form]:flex-1 [&>form>button]:w-full">
            <FollowButton kind="user" id={person.id} following={Boolean(follow)} returnTo={here} what={`@${person.username}`} />
            {/* (followed: the bell, told each time they post, as X and Instagram have it: lib/notifications/followed.ts) */}
            {follow ? (
              <span className="contents">
                <form action={bellAction} data-acts>
                  <input type="hidden" name="userId" value={person.id} />
                  <input type="hidden" name="on" value={follow.alerts ? "no" : "yes"} />
                  <input type="hidden" name="returnTo" value={here} />
                  <button type="submit" className="action" aria-pressed={follow.alerts} aria-label={follow.alerts ? `Stop telling me when @${person.username} posts` : `Tell me when @${person.username} posts`} title={follow.alerts ? "You are told each time they post" : "Be told each time they post"} data-bell>
                    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill={follow.alerts ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0" /></svg>
                  </button>
                </form>
              </span>
            ) : null}
            <Link href={`/messages/new?to=${person.username}`} className="button button-small" data-acts>Message</Link>
            <ShareButton look="icon" path={here} title={person.displayName || `@${person.username}`} />
            {viewer ? (
              <details className="relative" data-acts>
                <summary className="action cursor-pointer list-none" aria-label="More" title="More">
                  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
                </summary>
                <div className="absolute right-0 z-10 mt-1 grid w-44 gap-1 rounded-2xl bg-raised p-2 shadow-xl">
                {/* (muted: what they do stays out of your feeds and clips, and does not notify you; they are not told) */}
                <MuteButton userId={person.id} muted={Boolean(mute)} returnTo={here} who={`@${person.username}`} />
                <form action={blockAction} data-acts>
                  <input type="hidden" name="userId" value={person.id} />
                  <input type="hidden" name="block" value={block ? "no" : "yes"} />
                  <input type="hidden" name="returnTo" value={here} />
                  <button type="submit" className="button button-small button-quiet" aria-pressed={Boolean(block)}>{block ? "Unblock" : "Block"}</button>
                </form>
                <form action={restrictAction} data-acts>
                  <input type="hidden" name="userId" value={person.id} />
                  <input type="hidden" name="restrict" value={restricted ? "no" : "yes"} />
                  <input type="hidden" name="returnTo" value={here} />
                  <button type="submit" className="button button-small button-quiet" aria-pressed={Boolean(restricted)} title="Their comments on your posts wait for your approval, and they cannot start a conversation with you. They are not told.">{restricted ? "Stop restricting" : "Restrict"}</button>
                </form>
                </div>
              </details>
            ) : null}
          </div>
        )}
      {person.website ? (
        <p className="mt-2 flex items-center gap-1.5 text-sm">
          <svg viewBox="0 0 24 24" className="h-4 w-4 text-ink-soft" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
          <a href={person.website} target="_blank" rel="nofollow ugc noopener noreferrer" className="link">{hostOf(person.website) ?? person.website}</a>
          {/* (its own records name this account: lib/accounts/domain.ts) */}
          {domainProved(person) ? (
            <span className="inline-flex items-center gap-1 text-brand-ink" title="This website's own records name this account" data-domain-proved>
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor" /><path d="M4.6 8.2l2.3 2.3 4.5-4.8" fill="none" stroke="var(--paper)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              <span className="sr-only">Proved theirs</span>
            </span>
          ) : null}
        </p>
      ) : null}

      {/* (a news outlet's tip line: who sent a tip is not kept, lib/accounts/tips.ts) */}
      {takesTips(person) && !own ? (
        <details className="mt-3" data-tip-line>
          <summary className="link cursor-pointer text-sm">Send {person.displayName || `@${person.username}`} a tip</summary>
          <div className="mt-2 rounded-2xl bg-surface p-4">
            <ActionForm action={sendTipAction} submitLabel="Send the tip" submitClassName="button button-small" className="space-y-3">
              <input type="hidden" name="outlet" value={person.username} />
              <label className="block">
                <span className="label">What you know</span>
                <textarea name="body" required minLength={TIP_MIN} maxLength={TIP_MAX} rows={5} className="field" />
              </label>
              <label className="block">
                <span className="label">A way to reach you (optional)</span>
                <input name="contact" maxLength={TIP_CONTACT_MAX} autoComplete="off" placeholder="An email, a phone number, or nothing" className="field" />
              </label>
              <p className="hint">
                WePeop does not keep who sent a tip, even when you are signed in: only what you write here reaches the outlet and its editors. It is not end-to-end encrypted, so WePeop&apos;s server can read it. If you could be in danger, use the outlet&apos;s own secure way to reach it.
              </p>
            </ActionForm>
          </div>
        </details>
      ) : null}
      {takesTips(person) && own ? (
        <p className="mt-2 text-sm"><Link href={`/you/team/${person.username}#tips`} className="link">Tips sent to you</Link></p>
      ) : null}
      {lists || own ? (
        <p className="mt-2 text-sm">
          <Link href={`${here}/follows?tab=lists`} className="link">{own ? (lists ? `Your lists (${lists})` : "Make a list") : plural(lists, "list")}</Link>
        </p>
      ) : null}

      {/* Accuracy and corroborations, as plain as the follower count (lib/accounts/record.ts) */}
      <dl className="mt-4 grid grid-cols-2 gap-2" data-stats>
        {[
          ["Accuracy", reporter.accuracy === null ? "Not checked yet" : `${reporter.accuracy}%`],
          ["Corroborations", String(reporter.corroborations)],
        ].map(([name, value]) => (
          <div key={name} className="rounded-2xl bg-surface px-3 py-2">
            <dt className="text-xs text-ink-soft">{name}</dt>
            <dd className="text-lg font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {reporter.accuracy !== null ? <p className="hint mt-1">Accuracy: of the {reporter.checked === 1 ? "report" : `${reporter.checked} reports`} checked, the share verified. Reports not yet checked count neither way.</p> : null}
      {reporter.badges.length ? (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Badges" data-badges>
          {reporter.badges.map((badge) => (
            <li key={badge.key} className="badge label-verified" title={badge.why}>
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true"><path d="M8 1l2 4.3 4.7.6-3.4 3.2.9 4.6L8 11.5 3.8 13.7l.9-4.6L1.3 5.9 6 5.3z" fill="currentColor" /></svg>
              {badge.words}
            </li>
          ))}
        </ul>
      ) : null}

      <details className="card mt-4 p-4" data-trust>
        <summary className="cursor-pointer font-semibold">Trust</summary>
        <ul className="mt-3 space-y-1 text-sm">
          <li>Member since {dayOnly(person.createdAt)}</li>
          <li>{plural(reporter.verified, "report")} verified{reporter.disputed || reporter.falseReports ? `, ${reporter.disputed} disputed, ${reporter.falseReports} found false` : ""}</li>
          <li>{plural(reporter.corrections, "correction")} made to their own reports</li>
          <li>{reporter.removed ? `${plural(reporter.removed, "post")} taken down by a moderator` : "No post taken down by a moderator"} (<Link href="/help#rules" className="link">the four rules</Link>)</li>
          {reporter.topics.length ? <li>Covers most: {reporter.topics.join(", ")}</li> : null}
        </ul>
      <section aria-labelledby="record-title" className="mt-4 border-t border-rule pt-3">
        <h2 id="record-title" className="kicker">Evidence record</h2>
        {record.claims === 0 ? (
          <p className="mt-2 text-ink-soft">No claims made yet.</p>
        ) : (
          <>
            <p className="mt-2">
              {plural(record.claims, "claim")} made across {plural(record.posts, "post")}. As they stand today:
            </p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {ORDER.filter((status) => record.byStatus[status] > 0).map((status) => (
                <li key={status}>
                  <StatusBadge status={status} count={record.byStatus[status]} />
                </li>
              ))}
            </ul>
          </>
        )}
        {record.evidenceGiven || record.challengesMade || record.helpfulMarks ? (
          <p className="mt-3 text-sm">
            Attached {plural(record.evidenceGiven, "piece")} of evidence to other people&apos;s claims and {plural(record.challengesMade, "piece")} of counter-evidence. Marked as helpful {plural(record.helpfulMarks, "time")}.
          </p>
        ) : null}
        {record.claims ? <p className="hint mt-2">A count of what happened to this person&apos;s claims, not a rating of the person. Badges change as evidence is added.</p> : null}
      </section>
      </details>

      <nav aria-label="What they posted" className="-mx-4 mt-8 flex overflow-x-auto border-b border-rule px-4">
        {TABS.filter((option) => !("own" in option) || own).map((option) => (
          <Link key={option.key} href={tabHref(option.key)} className="tab" aria-current={option.key === tab ? "page" : undefined}>
            {option.label}
          </Link>
        ))}
      </nav>
      <div className="mt-4">
        {tab === "events" ? (
          events.length === 0 ? (
            <div className="py-10 text-center text-ink-soft">No event pages yet.</div>
          ) : (
            <ul className="space-y-3">
              {events.map((event) => (
                <li key={event.id} className="card p-4">
                  <p className="kicker">Event{event.location ? ` · ${event.location.name}` : ""}</p>
                  <h3 className="headline mt-1 text-lg"><Link href={`/events/${event.id}`} className="hover:underline">{event.title}</Link></h3>
                  <p className="mt-1 text-sm text-ink-soft">{plural(event._count.posts, "report")} · last added {timeAgo(event.updatedAt, now)}</p>
                </li>
              ))}
            </ul>
          )
        ) : tab === "hidden" ? (
          hidden.length === 0 ? (
            <div className="py-10 text-center text-ink-soft">Nothing hidden. A post you hide (from its page, or with the panic button) waits here until you show it again. Only you see this list.</div>
          ) : (
            <ul className="space-y-3" data-hidden-list>
              {hidden.map((post) => (
                <li key={post.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
                  <span className="min-w-0">
                    <Link href={`/post/${post.id}`} className="font-semibold hover:underline">{post.headline || excerpt(post.body, 90) || "A post"}</Link>
                    <span className="block text-sm text-ink-soft">Posted {timeAgo(post.createdAt, now)}{post.removedAt ? `, hidden ${timeAgo(post.removedAt, now)}` : ""}</span>
                  </span>
                  <form action={showPostAction}>
                    <input type="hidden" name="postId" value={post.id} />
                    <button type="submit" className="button button-small">Show it again</button>
                  </form>
                </li>
              ))}
            </ul>
          )
        ) : tab === "clips" ? (
          clips.length === 0 ? (
            <div className="py-10 text-center text-ink-soft">No clips yet.</div>
          ) : (
            <ul className="grid grid-cols-3 gap-1">
              {clips.map((clip) => (
                <li key={clip.id}>
                  <Link href={`/post/${clip.id}`} className="relative block aspect-[9/16] overflow-hidden rounded-md bg-black" aria-label={`Clip: ${clip.caption.slice(0, 80)}${clip.views ? `, ${viewsWord(clip.views)}` : ""}`}>
                    {clip.media ? (
                      // eslint-disable-next-line @next/next/no-img-element -- the small picture the site makes of an upload (a video's first moment)
                      <img src={`/media/${clip.media.id}/small`} alt="" loading="lazy" className="h-full w-full object-cover" />
                    ) : null}
                    <span className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/70 to-transparent p-1.5 text-xs font-semibold text-white" aria-hidden="true">
                      {clip.media?.kind === "VIDEO" ? <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor"><path d="M8 5v14l11-7z" /></svg> : null}
                      {clip.views ? viewsWord(clip.views).replace(/ views?$/, "") : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        ) : (
          <PostList
            posts={cards}
            now={now}
            saved={saved}
            pinnedId={pinned?.id ?? null}
            empty={tab === "reposts" ? "Nothing reposted yet." : tab === "articles" ? "No longer written reports yet." : tab === "corroborated" ? "You have not said you saw any report yet. Only you see this list." : "Nothing posted yet."}
          />
        )}
      </div>
      {page > 0 || more ? (
        <nav aria-label="Pages" className="mt-6 flex justify-between">
          {page > 0 ? <Link href={tabHref(tab, page - 1)} className="button">Newer</Link> : <span />}
          {more ? <Link href={tabHref(tab, page + 1)} className="button">Older</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
