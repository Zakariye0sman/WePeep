// A person's profile: who they say they are (a pseudonym is fine), and their record -- what has become of the claims
// they made. The record is counts, taken from the database as it stands; it is not a score and nobody is ranked by it.
//
// Since 15 October 2026 (the owner's list of what other platforms have): a cover picture across the top, a link of
// their own, how many follow them and how many people and places they follow (each a list, unless they keep the lists
// to themselves), and three tabs: their posts (the ones they pinned first, three at most), their clips (a grid, with how often each was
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
import { aboutLines, checkMarkOf } from "@/lib/accounts/about";
import { ActionForm } from "@/components/shell/action-form";
import { TIP_CONTACT_MAX, TIP_MAX, TIP_MIN, takesTips } from "@/lib/accounts/tips";
import { Avatar } from "@/components/people/avatar";
import { EmptyState } from "@/components/shell/empty-state";
import { MorePosts } from "@/components/feed/more-posts";
import { moreOfProfile } from "@/app/feed-actions";
import { StatusBadge } from "@/components/claims/badge";
import { FollowButton } from "@/components/people/follow-button";
import { MuteButton } from "@/components/people/mute-button";
import { PostList } from "@/components/posts/post-card";
import { ShareButton } from "@/components/posts/share-button";
import { VerifiedMark } from "@/components/people/verified-mark";
import type { ClaimStatus } from "@/lib/claims/status";
import { db } from "@/lib/db";
import { excerpt, plural, timeAgo, viewsWord } from "@/lib/site/format";
import { CLIP_GRID, PAGE_SIZE, cardOf, profileClips, profilePosts, profileReposts, trackRecord, type PostCard } from "@/lib/posts/queries";
import { followCounts, followedByYourOwn, pinnedPosts, similarAccounts } from "@/lib/accounts/profile";
import { savedAmong } from "@/lib/posts/saves";
import { getViewer } from "@/lib/accounts/session";
import { shareMeta, siteBase } from "@/lib/site/share";
import { hostOf, linkWords } from "@/lib/site/text";
import { reporterRecord } from "@/lib/accounts/record";
import { hideWhoAndWhere } from "@/lib/posts/anonymous";
import { hiddenPosts } from "@/lib/posts/hidden";
import { domainProved } from "@/lib/accounts/domain";
import { serverT } from "@/lib/site/i18n-server";

export const dynamic = "force-dynamic";

const ORDER: ClaimStatus[] = ["CORROBORATED", "SUPPORTED", "DISPUTED", "CONTRADICTED", "UNSUPPORTED"];
// (since 6 November 2026, the owner: three, and one of one's own. "Articles" showed the same posts again, the long ones;
// "Events" was made from the same posts; "Corroborated" was a list of one's own. An old link to any of them opens Posts.)
const TABS = [
  { key: "posts", label: "Posts" },
  { key: "clips", label: "Clips" },
  { key: "reposts", label: "Reposts" },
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
function Figure({ count, word, href }: { count: number | string; word: string; href?: string }) {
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
    select: { id: true, username: true, displayName: true, bio: true, role: true, createdAt: true, pausedAt: true, domainVerified: true, pronouns: true, verifiedAt: true, nameChanges: true, nameChangedAt: true, avatarId: true, coverId: true, website: true, links: true, showPlace: true, showFollows: true, verifiedAs: true, officialAs: true, reporterType: true, homeLocation: { select: { slug: true, name: true } } },
  });
  if (!person || !person.username) notFound();
  const viewer = await getViewer();
  const now = new Date();
  const own = viewer?.id === person.id;
  const t = await serverT();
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
  const [record, reporter, counts, follow, block, mute, restricted, lists, followsMe] = await Promise.all([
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
    // (whether they follow the reader: said to the reader alone, as the apps people know say it; they were told of it)
    viewer && !own ? db.follow.findFirst({ where: { followerId: person.id, userId: viewer.id }, select: { id: true } }) : null,
  ]);
  // (people the reader follows who follow them too, only those whose lists are public; and, followed, accounts like this one)
  const [followedBy, similar] = viewer && !own ? await Promise.all([followedByYourOwn(person.id, viewer.id), follow ? similarAccounts(person.id, viewer.id) : Promise.resolve([])]) : [null, []];
  // what the tab shows
  let cards: PostCard[] = [];
  let pinned: PostCard[] = [];
  let clips: Awaited<ReturnType<typeof profileClips>> = [];
  let hidden: Awaited<ReturnType<typeof hiddenPosts>> = [];
  let more = false;
  if (tab === "hidden") {
    hidden = await hiddenPosts(person.id, 100);
  } else if (tab === "clips") {
    const found = await profileClips(person.id, page, own);
    clips = found.slice(0, CLIP_GRID);
    more = found.length > CLIP_GRID;
  } else {
    const found = tab === "reposts" ? await profileReposts(person.id, page) : await profilePosts(person.id, page, own);
    more = found.length > PAGE_SIZE;
    cards = found.slice(0, PAGE_SIZE);
    if (tab === "posts") {
      // (the posts they pinned come first, on the first page, newest pinned first, and are not listed again below them)
      const pins = await pinnedPosts(person.id);
      if (pins.length) {
        pinned = page === 0 ? (await Promise.all(pins.map((id) => cardOf(id, person.id)))).filter((card): card is PostCard => card !== null) : [];
        cards = [...pinned, ...cards.filter((card) => !pins.includes(card.id))];
      }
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
          <div className={`grid min-w-0 flex-1 text-center ${reporter.accuracy === null ? "grid-cols-3" : "grid-cols-4"}`}>
            {/* (how many is always shown; who, unless they keep the lists to themselves) */}
            <Figure count={reporter.reports} word={t(reporter.reports === 1 ? "report" : "reports")} />
            <Figure count={counts.followers} word={t(counts.followers === 1 ? "follower" : "followers")} href={listsShown ? `${here}/follows?tab=followers` : undefined} />
            <Figure count={counts.following} word={t("following")} href={listsShown ? `${here}/follows?tab=following` : undefined} />
            {/* (how often their checked reports were verified, as plain as the follower count: the owner's spec; once one is checked) */}
            {reporter.accuracy === null ? null : <Figure count={`${reporter.accuracy}%`} word={t("accurate")} />}
          </div>
      </div>
      <div className="mt-3 min-w-0">
            {/* (a long name with no spaces in it goes onto a second line, not off the side of a phone) */}
            {/* (the name and one mark, no more: WePeop's check mark, for an account it confirmed or an official one, saying
                as what. Who vouches for what else is said once, in "About this account" below: the owner, 6 November 2026) */}
            <h1 className="headline break-words text-lg">
              {person.displayName || `@${person.username}`}
              {checkMarkOf(person) ? <VerifiedMark as={checkMarkOf(person)!} className="h-5 w-5 text-brand" /> : null}
            </h1>
            {/* (as they write them: lib/accounts/about.ts) */}
            {followsMe ? <p className="mt-0.5"><span className="rounded-md bg-surface px-1.5 py-0.5 text-xs font-medium text-ink-soft" data-follows-you>{t("Follows you")}</span></p> : null}
            {person.pronouns ? <p className="text-sm text-ink-soft" data-pronouns>{person.pronouns}</p> : null}
            {/* (the username once: in the app the bar above says it, as Instagram's does; with no name, the heading is it) */}
            {person.displayName ? <p className="text-ink-soft app:hidden">@{person.username}</p> : null}
            {place ? (
              <p className="text-sm text-ink-soft">
                {t("Reports from")} <Link href={`/discover/${place.slug}`} className="link">{place.name}</Link>
              </p>
            ) : null}
      </div>
      {person.bio ? <p className="mt-3 whitespace-pre-wrap">{person.bio}</p> : null}
      {/* (their link, in the bio as Instagram has it, before the buttons) */}
      {person.website ? (
        <p className="mt-2 flex items-center gap-1.5 text-sm">
          {/* (a website whose own records name this account has its link in green, not a second check mark that could be
              taken for WePeop's: lib/accounts/domain.ts; "About this account" says it in words) */}
          <svg viewBox="0 0 24 24" className={`h-4 w-4 ${domainProved(person) ? "text-brand-ink" : "text-ink-soft"}`} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
          <a href={person.website} target="_blank" rel="nofollow ugc noopener noreferrer" className={domainProved(person) ? "link font-semibold text-brand-ink" : "link"} title={domainProved(person) ? "This website's own records name this account" : undefined} data-domain-proved={domainProved(person) || undefined}>
            {hostOf(person.website) ?? person.website}
            {domainProved(person) ? <span className="sr-only"> (its own records name this account)</span> : null}
          </a>
        </p>
      ) : null}
      {/* (their other links, folded under the first, as Instagram says "and 2 more") */}
      {person.links.length ? (
        <details className="mt-1 text-sm" data-more-links>
          <summary className="w-fit cursor-pointer font-semibold text-ink-soft">{t(person.links.length === 1 ? "1 more link" : "{count} more links", { count: person.links.length })}</summary>
          <ul className="mt-1 space-y-1">
            {person.links.map((link) => (
              <li key={link}>
                <a href={link} target="_blank" rel="nofollow ugc noopener noreferrer" className="link">{linkWords(link)}</a>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {/* (what can be known about who is behind it, each saying who vouches for it: lib/accounts/about.ts) */}
      {/* ("Followed by Ana, Ben and 3 others", as Instagram says it: people the reader follows, whose lists are public) */}
      {followedBy && followedBy.count ? (
        <p className="mt-2 text-sm text-ink-soft" data-followed-by>
          {t("Followed by")}{" "}
          {followedBy.names.map((one, at) => (
            <span key={one.username}>
              {at ? ", " : null}
              <Link href={`/u/${one.username}`} className="font-semibold text-ink hover:underline">{one.name}</Link>
            </span>
          ))}
          {followedBy.count > followedBy.names.length ? <> {t("and {count} others", { count: followedBy.count - followedBy.names.length })}</> : null}
        </p>
      ) : null}
      {/* (and their record, lib/accounts/record.ts: one place for both since 7 November 2026, the owner: "About this account"
          and "Trust" said the same, "Joined" and "Member since" twice) */}
      <details className="mt-2 text-sm" data-about data-trust>
        <summary className="link w-fit cursor-pointer">{t("About this account")}</summary>
        <ul className="mt-2 space-y-1 text-ink-soft">
          {aboutLines(person).map((line) => (
            <li key={line}>{line}</li>
          ))}
          <li>{plural(reporter.verified, "report")} verified{reporter.disputed || reporter.falseReports ? `, ${reporter.disputed} disputed, ${reporter.falseReports} found false` : ""}{reporter.accuracy !== null ? `: ${reporter.accuracy}% of the ${plural(reporter.checked, "report")} checked (reports not yet checked count neither way)` : ""}.</li>
          {reporter.corroborations ? <li>&ldquo;I saw this too&rdquo; on their reports {plural(reporter.corroborations, "time")}.</li> : null}
          <li>{plural(reporter.corrections, "correction")} made to their own reports.</li>
          <li>{reporter.removed ? `${plural(reporter.removed, "post")} taken down by a moderator` : "No post taken down by a moderator"} (<Link href="/help#rules" className="link">the four rules</Link>).</li>
          {reporter.topics.length ? <li>Covers most: {reporter.topics.join(", ")}.</li> : null}
        </ul>
        <section aria-labelledby="record-title" className="mt-3 border-t border-rule pt-3">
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
        {own ? (
          // (your own profile: changing your name, a line about you, your place, and the rest is on the Settings screen;
          // how your reports are doing, and what is kept on this phone to finish)
          <div className="mt-3 flex items-center gap-1.5 [&>a]:min-w-0 [&>a]:flex-auto [&>a]:whitespace-nowrap [&>a]:px-2 [&>a]:text-[0.8125rem]">
            <Link href="/settings#settings-profile" className="button button-small" data-acts>{t("Edit profile")}</Link>
            {/* (no counts of views for a teen's account to chase: lib/accounts/teens.ts) */}
            {viewer?.teen ? null : <Link href="/you/dashboard" className="button button-small" data-acts>{t("Insights")}</Link>}
            <Link href="/outbox" className="button button-small" data-acts>{t("Drafts")}</Link>
            <ShareButton look="icon" path={here} title={person.displayName || `@${person.username}`} />
            {code ? (
              <details className="relative" data-acts>
                <summary className="action cursor-pointer list-none" aria-label={t("QR code")} title={t("QR code")}>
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
            <FollowButton kind="user" id={person.id} following={Boolean(follow)} back={Boolean(followsMe)} returnTo={here} what={`@${person.username}`} />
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
            <Link href={`/messages/new?to=${person.username}`} className="button button-small" data-acts>{t("Message")}</Link>
            <ShareButton look="icon" path={here} title={person.displayName || `@${person.username}`} />
            {viewer ? (
              <details className="relative" data-acts>
                <summary className="action cursor-pointer list-none" aria-label={t("More")} title={t("More")}>
                  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
                </summary>
                <div className="absolute right-0 z-10 mt-1 grid w-44 gap-1 rounded-2xl bg-raised p-2 shadow-xl">
                {/* (muted: what they do stays out of your feeds and clips, and does not notify you; they are not told) */}
                <MuteButton userId={person.id} muted={Boolean(mute)} returnTo={here} who={`@${person.username}`} />
                <form action={blockAction} data-acts>
                  <input type="hidden" name="userId" value={person.id} />
                  <input type="hidden" name="block" value={block ? "no" : "yes"} />
                  <input type="hidden" name="returnTo" value={here} />
                  <button type="submit" className="button button-small button-quiet" aria-pressed={Boolean(block)}>{t(block ? "Unblock" : "Block")}</button>
                </form>
                <form action={restrictAction} data-acts>
                  <input type="hidden" name="userId" value={person.id} />
                  <input type="hidden" name="restrict" value={restricted ? "no" : "yes"} />
                  <input type="hidden" name="returnTo" value={here} />
                  <button type="submit" className="button button-small button-quiet" aria-pressed={Boolean(restricted)} title="Their comments on your posts wait for your approval, and they cannot start a conversation with you. They are not told.">{t(restricted ? "Stop restricting" : "Restrict")}</button>
                </form>
                </div>
              </details>
            ) : null}
          </div>
        )}

      {/* (accounts like this one, for someone who follows it, as Instagram suggests them after a follow: lib/accounts/profile.ts) */}
      {similar.length ? (
        <details className="mt-3" data-similar>
          <summary className="link w-fit cursor-pointer text-sm">{t("Similar accounts")}</summary>
          <ul className="-mx-4 mt-2 flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {similar.map((one) => (
              <li key={one.id} className="w-32 shrink-0 rounded-2xl bg-surface p-3 text-center">
                <Link href={`/u/${one.username}`} className="block">
                  <span className="flex justify-center"><Avatar person={one} size={56} /></span>
                  <span className="mt-2 block truncate text-sm font-semibold">{one.displayName || `@${one.username}`}</span>
                  <span className="block truncate text-xs text-ink-soft">@{one.username}</span>
                </Link>
                <div className="mt-2 [&_button]:w-full">
                  <FollowButton kind="user" id={one.id} following={false} returnTo={here} what={`@${one.username}`} />
                </div>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {/* (a news outlet's tip line: who sent a tip is not kept, lib/accounts/tips.ts) */}
      {takesTips(person) && !own ? (
        <details className="mt-3" data-tip-line>
          <summary className="link cursor-pointer text-sm">{t("Send {name} a tip", { name: person.displayName || `@${person.username}` })}</summary>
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
        <p className="mt-2 text-sm"><Link href={`/you/team/${person.username}#tips`} className="link">{t("Tips sent to you")}</Link></p>
      ) : null}
      {lists || own ? (
        <p className="mt-2 text-sm">
          <Link href={`${here}/follows?tab=lists`} className="link">{own ? (lists ? t("Your lists ({count})", { count: lists }) : t("Make a list")) : t(lists === 1 ? "{count} list" : "{count} lists", { count: lists })}</Link>
        </p>
      ) : null}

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


      <nav aria-label="What they posted" className="-mx-4 mt-8 flex overflow-x-auto border-b border-rule px-4">
        {TABS.filter((option) => !("own" in option) || own).map((option) => (
          <Link key={option.key} href={tabHref(option.key)} className="tab" aria-current={option.key === tab ? "page" : undefined}>
            {t(option.label)}
          </Link>
        ))}
        {/* (their posts searched, as X's "from:" and Instagram's profile search: Search, kept to them) */}
        <Link href={`/search?from=${encodeURIComponent(person.username ?? "")}`} className="flex w-11 shrink-0 items-center justify-center text-ink-soft hover:text-ink" aria-label={own ? t("Search your posts") : t("Search @{name}'s posts", { name: person.username ?? "" })} title="Search these posts" data-search-posts>
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
        </Link>
      </nav>
      <div className="mt-4">
        {tab === "hidden" ? (
          hidden.length === 0 ? (
            <EmptyState icon="eye">{t("Nothing hidden. A post you hide (from its page, or with the panic button) waits here until you show it again. Only you see this list.")}</EmptyState>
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
            <EmptyState icon="camera" action={own ? { href: "/capture", label: t("Record a clip"), acts: true } : null}>{t("No clips yet.")}</EmptyState>
          ) : (
            <ul className="grid grid-cols-3 gap-0.5 app:-mx-4">
              {clips.map((clip) => (
                <li key={clip.id}>
                  <Link href={`/post/${clip.id}`} className="relative block aspect-[9/16] overflow-hidden bg-black" aria-label={`Clip: ${clip.caption.slice(0, 80)}${clip.views ? `, ${viewsWord(clip.views)}` : ""}`}>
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
            pinnedIds={new Set(pinned.map((card) => card.id))}
            empty={t(tab === "reposts" ? "Nothing reposted yet." : "Nothing posted yet.")}
            emptyIcon={tab === "reposts" ? "repost" : "document"}
            emptyAction={own && tab === "posts" ? { href: "/new", label: t("Report something"), acts: true } : null}
          />
        )}
      </div>
      {/* (posts and reposts after the first page come in as the reader scrolls: components/feed/more-posts.tsx; the clips'
          grid goes by its pages) */}
      {page === 0 && more && (tab === "posts" || tab === "reposts") ? (
        <MorePosts key={now.toISOString()} loadAction={moreOfProfile.bind(null, person.username, tab)} href={tabHref(tab)} />
      ) : page > 0 || more ? (
        <nav aria-label="Pages" className="mt-6 flex justify-between">
          {page > 0 ? <Link href={tabHref(tab, page - 1)} className="button">{t("Newer")}</Link> : <span />}
          {more ? <Link href={tabHref(tab, page + 1)} className="button">{t("Older")}</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
