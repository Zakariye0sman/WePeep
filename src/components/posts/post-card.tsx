// A post as it appears in a feed, laid out as in the feeds people know (the owner, 31 October 2026): the width of the
// screen with a fine line under it, not a box; the author's picture and name first; then its label (Verified, Unverified,
// Disputed or False: components/posts/status-label.tsx), what it says, and a row of icons. Likes and replies are counted
// there, and play no part in where the post sits.
import { livesHere } from "@/lib/posts/lives-here";
import Link from "next/link";
import { Fragment } from "react";

import { Avatar, InlineAvatar } from "@/components/people/avatar";
import { ClaimSummary } from "@/components/claims/badge";
import { getViewer } from "@/lib/accounts/session";
import { hideWhoAndWhere } from "@/lib/posts/anonymous";
import { CommentsButton } from "@/components/posts/comments-button";
import { LikeButton } from "@/components/posts/like-button";
import { likedAmong } from "@/lib/posts/votes";
import { FirstPosted, SourceLabels } from "@/components/posts/credibility";
import { StatusLabel } from "@/components/posts/status-label";
import { DevelopingMark } from "@/components/posts/developing-mark";
import { isDeveloping, latestPart } from "@/lib/posts/developing";
import { FeedVideos } from "@/components/feed/feed-videos";
import { LinkCard } from "@/components/posts/link-card";
import { TranslatePost } from "@/components/posts/translate-post";
import { SeenInFeed } from "@/components/feed/seen-in-feed";
import { VerifiedMark } from "@/components/people/verified-mark";
import { madeWithAi } from "@/lib/posts/credibility";
import { captureLabel } from "@/lib/posts/capture";
import { MediaCarousel } from "@/components/media/media-carousel";
import { PollBlock } from "@/components/posts/poll";
import { PostMenu } from "@/components/posts/post-menu";
import { QuotedPost } from "@/components/posts/quoted-post";
import { SensitiveCover } from "@/components/posts/sensitive-cover";
import { SaveButton } from "@/components/posts/save-button";
import { ShareButton } from "@/components/posts/share-button";
import { excerpt, fullDate, kindWord, placeWord, shortAgo, timeAgo, readingTime } from "@/lib/site/format";
import { linkOf } from "@/lib/posts/link-rules";
import { siteBase } from "@/lib/site/share";
import type { PostCard as Card } from "@/lib/posts/queries";
import { AppealMark } from "@/components/posts/appeal-mark";
import { EventBlock } from "@/components/posts/event-block";
import { translate, type Lang, type Words } from "@/lib/site/i18n";
import { currentLang } from "@/lib/site/i18n-server";
import { EmptyState, type EmptyAction } from "@/components/shell/empty-state";
import type { PeeperMood } from "@/components/peeper/peeper";
import type { RowIconName } from "@/components/shell/row-icon";
import type { WhyFeed } from "@/lib/posts/why";

/** Who wrote it; with `picture`, their profile picture before the name. */
export function Byline({ author, picture = false }: { author: { username: string | null; displayName: string | null; avatarId?: string | null; verifiedAs?: string | null }; picture?: boolean }) {
  // (no profile to open: an anonymous post's "Anonymous source" (lib/posts/anonymous.ts), or someone not yet named)
  if (!author.username) return <span className="font-semibold text-ink">{author.displayName || "A reporter"}</span>;
  return (
    <Link href={`/u/${author.username}`} className="font-semibold text-ink hover:underline">
      {picture ? <InlineAvatar person={author} /> : null}
      {author.displayName || `@${author.username}`}
      {author.verifiedAs ? <VerifiedMark as={author.verifiedAs} /> : null}
    </Link>
  );
}

/** The author's picture at the head of a post. (An anonymous post has no profile to open.) */
export function AuthorPicture({ author, size = 40 }: { author: { username: string | null; displayName: string | null; avatarId?: string | null }; size?: number }) {
  if (!author.username) return <Avatar person={author} size={size} />;
  return (
    <Link href={`/u/${author.username}`} tabIndex={-1} aria-hidden="true" className="h-fit shrink-0">
      <Avatar person={author} size={size} />
    </Link>
  );
}

/** A post's co-authors, after its author's name: " with @ben and Cat" (lib/posts/collaborators.ts). */
export function CoAuthors({ people }: { people?: { user: { username: string | null; displayName: string | null } }[] }) {
  if (!people?.length) return null;
  return (
    <span data-co-authors>
      {" with "}
      {people.map(({ user }, at) => (
        <Fragment key={user.username ?? at}>
          {at ? (at === people.length - 1 ? " and " : ", ") : null}
          <Byline author={user} />
        </Fragment>
      ))}
    </span>
  );
}

/**
 * The line beside a post's label: what it is (said once: kindWord), where from, when it happened, how long it takes to
 * read: "Analysis from Mill Street · happened 2 hours ago · 4 min read". With nothing to say what it is (an appeal's own
 * mark says it, an opinion's label), the place begins it: "From Mill Street".
 */
/** When it was filmed (or taken) and when it was sent, said when they are more than this far apart. */
const MADE_SENT_GAP_MS = 15 * 60_000;

/**
 * "Filmed 2:14 pm · Sent 6:40 pm" (the owner, 7 November 2026): when its first picture or video was recorded with the
 * app's camera, and when it was posted, if they are more than a quarter of an hour apart (written with no connection, and
 * sent later): the day too when it is not the same. Never on an anonymous post, whose times could point to its reporter.
 */
export function madeAndSent(post: { anonymous?: boolean; createdAt: Date; media?: readonly { kind: string; capturedAt?: Date | null; capturedInApp?: boolean | null }[] }, t: Words, lang: Lang): string | null {
  if (post.anonymous) return null;
  const made = post.media?.find((file) => file.capturedInApp && file.capturedAt);
  if (!made?.capturedAt || post.createdAt.getTime() - made.capturedAt.getTime() <= MADE_SENT_GAP_MS) return null;
  const sameDay = made.capturedAt.toDateString() === post.createdAt.toDateString();
  const clock = new Intl.DateTimeFormat(lang, sameDay ? { hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return t(made.kind === "VIDEO" ? "Filmed {made} · Sent {sent}" : "Taken {made} · Sent {sent}", { made: clock.format(made.capturedAt), sent: clock.format(post.createdAt) });
}

export function Kicker({ post, t, lang, happened = null, madeSent = null }: { post: Parameters<typeof kindWord>[0] & { body: string; location: { slug: string; name: string } | null }; t: Words; lang: Lang; happened?: string | null; madeSent?: string | null }) {
  const kind = kindWord(post);
  const where = post.location ? (
    <>
      {t(kind ? placeWord(post.type) : placeWord(post.type) === "in" ? "In" : "From")}{" "}
      <Link href={`/discover/${post.location.slug}`} className="hover:text-ink hover:underline">{post.location.name}</Link>
    </>
  ) : null;
  const first = kind || where ? <>{kind ? t(kind) : null}{kind && where ? " " : null}{where}</> : null;
  const read = readingTime(post.body, lang);
  // (when it was recorded and when it was sent, where they are far apart: said in place of when the reporter says it happened)
  const parts = [first, madeSent ?? (happened ? t(first ? "happened {when}" : "Happened {when}", { when: happened }) : null), read].filter(Boolean);
  if (!parts.length) return null;
  return (
    <p className="kicker">
      {parts.map((part, at) => (
        <Fragment key={at}>{at ? " · " : null}{part}</Fragment>
      ))}
    </p>
  );
}

export function Times({ createdAt, eventAt, now }: { createdAt: Date; eventAt: Date | null; now: Date }) {
  return (
    <>
      <time dateTime={createdAt.toISOString()} title={fullDate(createdAt)} className="dateline normal-case">
        Posted {timeAgo(createdAt, now)}
      </time>
      {eventAt ? (
        <>
          {" · "}
          <time dateTime={eventAt.toISOString()} title={fullDate(eventAt)} className="dateline normal-case">
            Happened {timeAgo(eventAt, now)}
          </time>
        </>
      ) : null}
    </>
  );
}

/** `feed`: the feed it is in (Home's, Discover's list), for "Why am I seeing this?" in its menu. */
export async function PostCard({ post, now, saved = false, liked = false, pinned = false, feed }: { post: Card; now: Date; saved?: boolean; liked?: boolean; pinned?: boolean; feed?: WhyFeed }) {
  // (a thread: the post and what its author added to it, lib/posts/threads.ts; the replies are everyone else's)
  const replies = post._count.thread - post.threadParts;
  // (in the page's language: lib/site/i18n.ts)
  const lang = await currentLang();
  const t: Words = (phrase, values) => translate(lang, phrase, values);
  return (
    <article className="post scroll-mt-20" data-hold-menu data-seen={post.id}>
      {pinned ? (
        <p className="mb-1 flex items-center gap-2 pl-[3.25rem] text-sm font-semibold text-ink-soft">
          <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7" /></svg>
          {t("Pinned")}
        </p>
      ) : null}
      {post.repostedBy ? (
        <p className="mb-1 pl-[3.25rem] text-sm text-ink-soft">
          {t("Reposted by")} <Byline author={post.repostedBy} />
        </p>
      ) : null}
      <div className="flex gap-3">
        {/* (what a compact feed leaves out is marked data-card-more: components/feed/compact.tsx) */}
        <span data-card-more className="contents"><AuthorPicture author={post.author} /></span>
        <div className="min-w-0 flex-1">
          {/* Who wrote it, and when; what else can be done with it, at the end of the line */}
          <div className="flex items-start">
            <p className="flex min-w-0 flex-1 items-baseline gap-1 text-sm leading-snug text-ink-soft">
              <span className="min-w-0 truncate">
                <Byline author={post.author} />
                <CoAuthors people={post.collaborators} />
                {post.community ? <> {t("in")} <Link href={`/c/${post.community.slug}`} className="font-semibold text-ink hover:underline" data-community>{post.community.name}</Link></> : null}
              </span>
              <span className="shrink-0">
                {"· "}
                <time dateTime={post.createdAt.toISOString()} title={fullDate(post.createdAt)} className="dateline normal-case">{shortAgo(post.createdAt, now, lang)}</time>
              </span>
            </p>
            {/* (also opened by a finger held on the post: components/posts/post-menu.tsx) */}
            <span className="-mr-3 -mt-3 shrink-0">
              <PostMenu postId={post.id} title={post.headline || excerpt(post.body, 90)} author={post.author} reply={Boolean(post.parentId)} footage={!post.parentId && post.status !== "FALSE" && post.media.some((file) => file.kind === "IMAGE" || file.kind === "VIDEO")} feed={feed} />
            </span>
          </div>
          {/* Its label, then what it is and where it is from, as people say it: "Footage from Mill Street". (A tap on the
              label: what is known about it, on its page.) */}
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            {/* (a question to people nearby is not a report: it has no label, /ask) */}
            {post.asking ? <span className="kicker" data-asking>{t("Someone asks")}</span> : <StatusLabel status={post.status} stance={post.stance} href={`/post/${post.id}#context`} />}
            {/* (corrected: its author corrected it, or a label it had shown was overturned; its history is on its page) */}
            {post.correctedAt && !post.asking ? <span className="badge label-unverified" data-corrected>{t("Corrected")}</span> : null}
            <AppealMark appeal={post.appeal} closedAt={post.appealClosedAt} />
            {post.fixedAt ? <span className="badge label-verified" data-fixed>{t("Fixed")}</span> : null}
            {post.example ? <span className="badge" data-example>{t("Example")}</span> : null}
            {isDeveloping({ ...post, latestPartAt: latestPart(post.author.id, post.thread) }, now) ? <DevelopingMark /> : null}
            <Kicker post={post} t={t} lang={lang} happened={post.eventAt ? timeAgo(post.eventAt, now, lang) : null} madeSent={madeAndSent(post, t, lang)} />
          </div>
          <div className="mt-2 min-w-0">
            <h2 className={`text-base leading-snug ${post.headline ? "headline text-lg !font-bold" : ""}`}>
              <Link href={`/post/${post.id}`} className="hover:underline">
                {post.headline || excerpt(post.body, 90)}
              </Link>
            </h2>
            {post.headline ? <p className="mt-1 text-base leading-snug" data-card-more>{excerpt(post.body, 200)}</p> : null}
            <span data-card-more className="contents"><TranslatePost postId={post.id} language={post.language} short /></span>
          </div>
          <div data-card-more>
          {/* (the link it gives, as a card, when it has no pictures or anything else of its own to show) */}
          {post.media.length === 0 && !post.poll && !post.event && !post.quoteOf && linkOf(post, siteBase().host) ? <LinkCard postId={post.id} /> : null}
          {/* Its pictures and videos, all of them, a swipe apart (components/media/media-carousel.tsx). A video is on the card
              itself, whole (the owner's decision: not a square that only says "Video"); in front of the reader it plays by
              itself, without sound, as in the feeds people know (components/feed/feed-videos.tsx). A tap on a picture opens it
              full screen; two taps like the post. */}
          <SensitiveCover sensitive={post.sensitive && post.media.length > 0} className="mt-3 overflow-hidden rounded-2xl">
            <MediaCarousel postId={post.id} items={post.media} clip={post.clip} />
            {/* (a report in sound alone, for when filming was not safe: components/camera/sound-report.tsx) */}
            {post.media.filter((file) => file.kind === "AUDIO").map((file) => (
              <div key={file.id} className="mt-2 rounded-2xl bg-surface p-3" data-sound-report>
                <p className="mb-2 text-sm font-semibold">{t("Sound only")}</p>
                <audio src={`/media/${file.id}`} controls preload="none" className="w-full" aria-label={file.altText ?? "A sound recording"} />
              </div>
            ))}
          </SensitiveCover>
          {post.event ? <EventBlock event={post.event} /> : null}
          {post.poll ? <PollBlock poll={post.poll} authorId={post.author.id} /> : null}
          <QuotedPost post={post.quoteOf} quoted={post.quoted} />
          {/* (the claims' badges, when it has claims marked: its label already says whether it is confirmed) */}
          {post.claims.length ? (
            <div className="mt-3">
              <ClaimSummary claims={post.claims} />
            </div>
          ) : null}
          {/* (shown as theirs only to them: everyone else's copy says "Anonymous source" and has no author id) */}
          {post.anonymous && post.author.id ? <p className="mt-1 text-xs text-ink-soft" data-anonymous-own>{t("Posted as “Anonymous source”: only you see that it is yours.")}</p> : null}
          <FirstPosted media={post.media} className="mt-1" />
          {/* (who reported it, firsthand or not, where its footage was made, whether with AI, and context a moderator added:
              lib/posts/credibility.ts) */}
          <SourceLabels className="mt-2" verifiedAs={post.author.verifiedAs} officialAs={post.author.officialAs} ai={madeWithAi(post)} context={Boolean(post.contextNote)} status={post.status} capture={captureLabel(post.media)} reporter={false} local={livesHere(post)} />
          {post.threadParts ? <p className="mt-2 text-sm"><Link href={`/post/${post.id}#thread`} className="font-semibold hover:underline">{t("Thread of {count}", { count: post.threadParts + 1 })}</Link></p> : null}
          {/* The row every feed has. (a tragedy has no like, on its page; a heated thread says no count, to take the heat out of it) */}
          <div className="-ml-3 mt-1 flex items-center justify-between sm:justify-start sm:gap-8">
            {post.parentId ? null : <CommentsButton postId={post.id} count={post.status === "DISPUTED" || post.slowSeconds ? 0 : replies} />}
            {post.sensitive || post.incident?.serious || post.incident?.memorial ? null : <LikeButton postId={post.id} likes={post._count.votes} liked={liked} />}
            <SaveButton postId={post.id} saved={saved} />
            <ShareButton look="icon" path={`/post/${post.id}`} title={post.headline || excerpt(post.body, 90)} message={`/messages/new?post=${post.id}`} status={post.status} stance={post.stance} repost={post.parentId ? undefined : { postId: post.id, authorId: post.author.id }} />
          </div>
          </div>
        </div>
      </div>
    </article>
  );
}

/**
 * `saved`: which of the posts the reader saved (lib/posts/saves.ts). `pinnedIds`: the posts their author pinned, said so. The
 * cards seen are counted for their authors' Insights (components/feed/seen-in-feed.tsx).
 */
export async function PostList({ posts: read, now, empty, emptyIcon, emptyAction = null, emptyPeeper, saved, pinnedIds, between, feed }: { posts: Card[]; now: Date; empty: React.ReactNode; emptyIcon?: RowIconName; emptyAction?: EmptyAction | null; emptyPeeper?: PeeperMood; saved?: ReadonlySet<string>; pinnedIds?: ReadonlySet<string>; between?: ReadonlyMap<number, { key: string; card: React.ReactNode }>; feed?: WhyFeed }) {
  // (nothing said for an empty list: nothing shown, as where the list is a part of a page that says so itself)
  if (read.length === 0) return empty === null || empty === undefined ? null : <EmptyState icon={emptyIcon} action={emptyAction} peeper={emptyPeeper}>{empty}</EmptyState>;
  const viewer = await getViewer();
  // (whatever list this is, and whatever its query did: the last line before a name reaches a page, lib/posts/anonymous.ts)
  const posts = hideWhoAndWhere(read, viewer?.id, now);
  const liked = await likedAmong(viewer?.id, posts.map((post) => post.id));
  return (
    <SeenInFeed>
      <FeedVideos watch={posts.map((post) => post.id).join(" ")}>
        <ol>
          {posts.map((post, index) => (
            <Fragment key={post.id}>
              <li>
                <PostCard post={post} now={now} saved={saved?.has(post.id)} liked={liked.has(post.id)} pinned={pinnedIds?.has(post.id)} feed={feed} />
              </li>
              {/* (something else the feed has, after this post: a newsroom's story on Home) */}
              {between?.has(index) ? <li key={between.get(index)!.key} className="py-3 empty:hidden">{between.get(index)!.card}</li> : null}
            </Fragment>
          ))}
        </ol>
      </FeedVideos>
    </SeenInFeed>
  );
}
