// A person's profile: who they say they are (a pseudonym is fine), and their record -- what has become of the claims
// they made. The record is counts, taken from the database as it stands; it is not a score and nobody is ranked by it.
//
// Since 15 October 2026 (the owner's list of what other platforms have): a cover picture across the top, a link of
// their own, how many follow them and how many people and places they follow (each a list, unless they keep the lists
// to themselves), and three tabs: their posts (the one they pinned first), their clips (a grid, with how often each was
// watched), and what they reposted.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";

import { blockAction } from "@/app/actions";
import { Avatar } from "@/components/people/avatar";
import { StatusBadge } from "@/components/claims/badge";
import { FollowButton } from "@/components/people/follow-button";
import { MuteButton } from "@/components/people/mute-button";
import { PostList } from "@/components/posts/post-card";
import { ShareButton } from "@/components/posts/share-button";
import { StoryRing } from "@/components/stories/story-ring";
import { VerifiedMark } from "@/components/people/verified-mark";
import type { ClaimStatus } from "@/lib/claims/status";
import { db } from "@/lib/db";
import { dayOnly, plural, viewsWord } from "@/lib/site/format";
import { CLIP_GRID, PAGE_SIZE, cardOf, profileClips, profilePosts, profileReposts, trackRecord, type PostCard } from "@/lib/posts/queries";
import { followCounts } from "@/lib/accounts/profile";
import { savedAmong } from "@/lib/posts/saves";
import { getViewer } from "@/lib/accounts/session";
import { hasStories } from "@/lib/stories";
import { shareMeta, siteBase } from "@/lib/site/share";
import { hostOf } from "@/lib/site/text";

export const dynamic = "force-dynamic";

const ORDER: ClaimStatus[] = ["CORROBORATED", "SUPPORTED", "DISPUTED", "CONTRADICTED", "UNSUPPORTED"];
const TABS = [
  { key: "posts", label: "Posts" },
  { key: "clips", label: "Clips" },
  { key: "reposts", label: "Reposts" },
] as const;
type Tab = (typeof TABS)[number]["key"];

export async function generateMetadata({ params }: PageProps<"/u/[username]">): Promise<Metadata> {
  const { username } = await params;
  const name = decodeURIComponent(username);
  const person = await db.user.findUnique({ where: { username: name }, select: { username: true, displayName: true, bio: true, avatarId: true } });
  if (!person?.username) return { title: `@${name}` };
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

export default async function ProfilePage({ params, searchParams }: PageProps<"/u/[username]">) {
  const { username } = await params;
  const query = await searchParams;
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const page = Math.max(0, Number(one(query.page)) || 0);
  const tab: Tab = TABS.some((option) => option.key === one(query.tab)) ? (one(query.tab) as Tab) : "posts";
  const person = await db.user.findUnique({
    where: { username: decodeURIComponent(username).toLowerCase() },
    select: { id: true, username: true, displayName: true, bio: true, role: true, createdAt: true, avatarId: true, coverId: true, website: true, pinnedPostId: true, showPlace: true, showFollows: true, verifiedAs: true, homeLocation: { select: { slug: true, name: true } } },
  });
  if (!person || !person.username) notFound();
  const viewer = await getViewer();
  const now = new Date();
  const own = viewer?.id === person.id;
  const [record, counts, follow, block, mute, stories] = await Promise.all([
    trackRecord(person.id),
    followCounts(person.id),
    viewer && !own ? db.follow.findFirst({ where: { followerId: viewer.id, userId: person.id }, select: { id: true } }) : null,
    viewer && !own ? db.block.findUnique({ where: { blockerId_blockedId: { blockerId: viewer.id, blockedId: person.id } }, select: { blockerId: true } }) : null,
    viewer && !own ? db.mute.findUnique({ where: { muterId_mutedId: { muterId: viewer.id, mutedId: person.id } }, select: { mutedId: true } }) : null,
    // (their stories, for someone who may see them: the ring round their picture, which opens them)
    hasStories(viewer?.id, person.id, now),
  ]);
  // what the tab shows
  let cards: PostCard[] = [];
  let pinned: PostCard | null = null;
  let clips: Awaited<ReturnType<typeof profileClips>> = [];
  let more = false;
  if (tab === "clips") {
    const found = await profileClips(person.id, page);
    clips = found.slice(0, CLIP_GRID);
    more = found.length > CLIP_GRID;
  } else {
    const found = tab === "reposts" ? await profileReposts(person.id, page) : await profilePosts(person.id, page);
    more = found.length > PAGE_SIZE;
    cards = found.slice(0, PAGE_SIZE);
    if (tab === "posts" && person.pinnedPostId) {
      // (the post they pinned comes first, on the first page, and is not listed again below it)
      pinned = page === 0 ? await cardOf(person.pinnedPostId, person.id) : null;
      cards = cards.filter((card) => card.id !== person.pinnedPostId);
      if (pinned) cards = [pinned, ...cards];
    }
  }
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
      {person.coverId ? (
        // eslint-disable-next-line @next/next/no-img-element -- an uploaded picture served by this site, stripped of its hidden details
        <img src={`/media/${person.coverId}`} alt="" className="mb-4 aspect-[3/1] w-full rounded-xl border border-rule object-cover app:-mx-4 app:-mt-5 app:w-[calc(100%+2rem)] app:max-w-none app:rounded-none app:border-x-0 app:border-t-0" />
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-4">
          {stories ? (
            <Link href={`/stories/${person.username}`} aria-label={`${person.displayName || `@${person.username}`}'s story${stories === "new" ? ", new" : ""}`} className="shrink-0">
              <StoryRing state={stories}><Avatar person={person} size={72} /></StoryRing>
            </Link>
          ) : (
            <Avatar person={person} size={72} />
          )}
          <div className="min-w-0">
            <h1 className="headline text-3xl">
              {person.displayName || `@${person.username}`}
              {person.verifiedAs ? <VerifiedMark as={person.verifiedAs} className="h-6 w-6 text-brand" /> : null}
            </h1>
            {/* (what Prosophic confirmed the account to be: lib/accounts/verified.ts) */}
            {person.verifiedAs ? <p className="text-sm font-semibold text-brand-ink" data-verified-as>Verified: {person.verifiedAs}</p> : null}
            <p className="text-ink-soft">
              @{person.username}
              {person.role !== "USER" ? ` · ${person.role === "ADMIN" ? "Administrator" : "Moderator"}` : ""} · joined {dayOnly(person.createdAt)}
            </p>
            {/* (how many is always shown; who, unless they keep the lists to themselves) */}
            <p className="text-sm">
              {listsShown ? <Link href={`${here}/followers`} className="hover:underline"><strong>{counts.followers}</strong> {counts.followers === 1 ? "follower" : "followers"}</Link> : <span><strong>{counts.followers}</strong> {counts.followers === 1 ? "follower" : "followers"}</span>}
              {" · "}
              {listsShown ? <Link href={`${here}/following`} className="hover:underline"><strong>{counts.following}</strong> following</Link> : <span><strong>{counts.following}</strong> following</span>}
            </p>
            {place ? (
              <p className="text-sm text-ink-soft">
                Reports from <Link href={`/discover/${place.slug}`} className="link">{place.name}</Link>
              </p>
            ) : null}
          </div>
        </div>
        {own ? (
          // (your own profile: changing your name, a line about you, your place, and the rest is on the Settings screen)
          <div className="flex flex-wrap gap-2">
            <Link href="/settings" className="button button-small" data-acts>Settings</Link>
            <ShareButton path={here} title={person.displayName || `@${person.username}`} />
            {code ? (
              <details className="relative" data-acts>
                <summary className="button button-small cursor-pointer list-none">QR code</summary>
                <div className="absolute right-0 z-10 mt-2 w-56 rounded-lg border border-rule bg-raised p-3 shadow-lg">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a picture drawn here from this profile's own address */}
                  <img src={`data:image/svg+xml;utf8,${encodeURIComponent(code)}`} alt="A code that opens your profile on another phone" width={200} height={200} className="h-auto w-full rounded border border-rule bg-white" />
                  <p className="hint mt-2">Scan it with a phone&apos;s camera to open your profile.</p>
                </div>
              </details>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <FollowButton kind="user" id={person.id} following={Boolean(follow)} returnTo={here} what={`@${person.username}`} />
            <Link href={`/messages/new?to=${person.username}`} className="button button-small" data-acts>Message</Link>
            <ShareButton path={here} title={person.displayName || `@${person.username}`} />
            {viewer ? (
              <>
                {/* (muted: what they do stays out of your feeds and clips, and does not notify you; they are not told) */}
                <MuteButton userId={person.id} muted={Boolean(mute)} returnTo={here} who={`@${person.username}`} />
                <form action={blockAction} data-acts>
                  <input type="hidden" name="userId" value={person.id} />
                  <input type="hidden" name="block" value={block ? "no" : "yes"} />
                  <input type="hidden" name="returnTo" value={here} />
                  <button type="submit" className="button button-small button-quiet" aria-pressed={Boolean(block)}>{block ? "Unblock" : "Block"}</button>
                </form>
              </>
            ) : null}
          </div>
        )}
      </div>
      {person.bio ? <p className="mt-3 whitespace-pre-wrap">{person.bio}</p> : null}
      {person.website ? (
        <p className="mt-2 flex items-center gap-1.5 text-sm">
          <svg viewBox="0 0 24 24" className="h-4 w-4 text-ink-soft" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
          <a href={person.website} target="_blank" rel="nofollow ugc noopener noreferrer" className="link">{hostOf(person.website) ?? person.website}</a>
        </p>
      ) : null}

      <section aria-labelledby="record-title" className="card mt-5 p-4">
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

      <nav aria-label="What they posted" className="-mx-4 mt-8 flex overflow-x-auto border-b border-rule px-4">
        {TABS.map((option) => (
          <Link key={option.key} href={tabHref(option.key)} className="tab" aria-current={option.key === tab ? "page" : undefined}>
            {option.label}
          </Link>
        ))}
      </nav>
      <div className="mt-4">
        {tab === "clips" ? (
          clips.length === 0 ? (
            <div className="card p-6 text-ink-soft">No clips yet.</div>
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
            empty={tab === "reposts" ? "Nothing reposted yet." : "Nothing posted yet."}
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
