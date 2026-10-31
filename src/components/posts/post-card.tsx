// A post as it appears in a feed. Its label comes first (Verified, Unverified, Disputed or False:
// components/posts/status-label.tsx), then the badges on its claims; likes and replies are shown small, last, and play
// no part in where the card sits.
import Link from "next/link";
import { Fragment } from "react";

import { InlineAvatar } from "@/components/people/avatar";
import { ClaimSummary } from "@/components/claims/badge";
import { CommentsButton } from "@/components/posts/comments-button";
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
import { excerpt, fullDate, placeWord, plural, postKind, timeAgo } from "@/lib/site/format";
import { linkOf } from "@/lib/posts/link-rules";
import { siteBase } from "@/lib/site/share";
import type { PostCard as Card } from "@/lib/posts/queries";
import { EventBlock } from "@/components/posts/event-block";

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

export function Times({ createdAt, eventAt, now }: { createdAt: Date; eventAt: Date | null; now: Date }) {
  return (
    <>
      <time dateTime={createdAt.toISOString()} title={fullDate(createdAt)}>
        Posted {timeAgo(createdAt, now)}
      </time>
      {eventAt ? (
        <>
          {" · "}
          <time dateTime={eventAt.toISOString()} title={fullDate(eventAt)}>
            Happened {timeAgo(eventAt, now)}
          </time>
        </>
      ) : null}
    </>
  );
}

export function PostCard({ post, now, saved = false, pinned = false }: { post: Card; now: Date; saved?: boolean; pinned?: boolean }) {
  // (a thread: the post and what its author added to it, lib/posts/threads.ts; the replies are everyone else's)
  const replies = post._count.thread - post.threadParts;
  // (likes are a count Calm mode leaves out: data-counts, components/settings/calm.tsx)
  const counts = [
    post.threadParts ? { part: <Link href={`/post/${post.id}#thread`} className="font-semibold text-ink hover:underline">Thread of {post.threadParts + 1}</Link>, count: false } : null,
    // (no reply count on a heated thread, to take the heat out of it: disputed, or in slow mode)
    replies && post.status !== "DISPUTED" && !post.slowSeconds ? { part: plural(replies, "reply", "replies"), count: false } : null,
    post._count.votes ? { part: plural(post._count.votes, "like"), count: true } : null,
  ].filter((one) => one !== null);
  return (
    <article className="card scroll-mt-20 p-4" data-hold-menu data-seen={post.id}>
      {pinned ? (
        <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink-soft">
          <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7" /></svg>
          Pinned
        </p>
      ) : null}
      {post.repostedBy ? (
        <p className="mb-2 text-sm text-ink-soft">
          Reposted by <Byline author={post.repostedBy} />
        </p>
      ) : null}
      {/* Its label, then what it is and where it is from, as people say it: "Footage from Mill Street". (A tap on the
          label: what is known about it, on its page.) */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {/* (a question to people nearby is not a report: it has no label, /ask) */}
        {post.asking ? <span className="kicker" data-asking>Someone asks</span> : <StatusLabel status={post.status} stance={post.stance} href={`/post/${post.id}#context`} />}
        {isDeveloping({ ...post, latestPartAt: latestPart(post.author.id, post.thread) }, now) ? <DevelopingMark /> : null}
        <p className="kicker">
          {postKind(post)}
          {post.location ? (
            <>
              {" "}
              {placeWord(post.type)}{" "}
              <Link href={`/discover/${post.location.slug}`} className="hover:text-ink hover:underline">
                {post.location.name}
              </Link>
            </>
          ) : null}
        </p>
      </div>
      <div className="mt-2 min-w-0">
        <h2 className="headline text-xl">
          <Link href={`/post/${post.id}`} className="hover:underline">
            {post.headline || excerpt(post.body, 90)}
          </Link>
        </h2>
        {post.headline ? <p className="mt-1 text-ink-soft">{excerpt(post.body, 200)}</p> : null}
        <TranslatePost postId={post.id} language={post.language} short />
      </div>
      {/* (the link it gives, as a card, when it has no pictures or anything else of its own to show) */}
      {post.media.length === 0 && !post.poll && !post.event && !post.quoteOf && linkOf(post, siteBase().host) ? <LinkCard postId={post.id} /> : null}
      {/* Its pictures and videos, all of them, a swipe apart (components/media/media-carousel.tsx). A video is on the card
          itself, whole (the owner's decision: not a square that only says "Video"); in front of the reader it plays by
          itself, without sound, as in the feeds people know (components/feed/feed-videos.tsx). A tap on a picture opens it
          full screen; two taps like the post. */}
      <SensitiveCover sensitive={post.sensitive && post.media.length > 0} className="mt-3">
        <MediaCarousel postId={post.id} items={post.media} clip={post.clip} />
        {/* (a report in sound alone, for when filming was not safe: components/camera/sound-report.tsx) */}
        {post.media.filter((file) => file.kind === "AUDIO").map((file) => (
          <div key={file.id} className="mt-2 rounded-lg border border-rule bg-surface p-3" data-sound-report>
            <p className="mb-2 text-sm font-semibold">Sound only</p>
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
      <p className="mt-3 text-sm text-ink-soft">
        <Byline author={post.author} picture />
        <CoAuthors people={post.collaborators} />
        {post.community ? <> in <Link href={`/c/${post.community.slug}`} className="font-semibold text-ink hover:underline" data-community>{post.community.name}</Link></> : null} · <Times createdAt={post.createdAt} eventAt={post.eventAt} now={now} />
      </p>
      {/* (shown as theirs only to them: everyone else's copy says "Anonymous source" and has no author id) */}
      {post.anonymous && post.author.id ? <p className="mt-1 text-xs text-ink-soft" data-anonymous-own>Posted as &ldquo;Anonymous source&rdquo;: only you see that it is yours.</p> : null}
      <FirstPosted media={post.media} className="mt-1" />
      {/* (who reported it, firsthand or not, where its footage was made, whether with AI, and context a moderator added:
          lib/posts/credibility.ts) */}
      <SourceLabels className="mt-2" verifiedAs={post.author.verifiedAs} officialAs={post.author.officialAs} ai={madeWithAi(post)} context={Boolean(post.contextNote)} status={post.status} stance={post.stance} capture={captureLabel(post.media)} />
      <div className="mt-1 flex items-center justify-between gap-2">
        {/* (only what there is: no "0 replies · 0 likes" under every new post) */}
        <p className="text-xs text-ink-soft">
          {counts.map(({ part, count }, at) => (
            <span key={at} data-counts={count || undefined}>
              {at ? " · " : null}
              {part}
            </span>
          ))}
        </p>
        <span className="-my-2 -mr-2 flex items-center">
          {post.parentId ? null : <CommentsButton postId={post.id} />}
          <SaveButton postId={post.id} saved={saved} />
          <ShareButton look="icon" path={`/post/${post.id}`} title={post.headline || excerpt(post.body, 90)} message={`/messages/new?post=${post.id}`} status={post.status} stance={post.stance} repost={post.parentId ? undefined : { postId: post.id, authorId: post.author.id }} />
          {/* (and the rest, also opened by a finger held on the card: components/posts/post-menu.tsx) */}
          <PostMenu postId={post.id} title={post.headline || excerpt(post.body, 90)} author={post.author} reply={Boolean(post.parentId)} footage={!post.parentId && post.status !== "FALSE" && post.media.some((file) => file.kind === "IMAGE" || file.kind === "VIDEO")} />
        </span>
      </div>
    </article>
  );
}

/**
 * `saved`: which of the posts the reader saved (lib/posts/saves.ts). `pinnedId`: the post its author pinned, said so. The
 * cards seen are counted for their authors' Insights (components/feed/seen-in-feed.tsx).
 */
export function PostList({ posts, now, empty, saved, pinnedId, between }: { posts: Card[]; now: Date; empty: React.ReactNode; saved?: ReadonlySet<string>; pinnedId?: string | null; between?: ReadonlyMap<number, { key: string; card: React.ReactNode }> }) {
  if (posts.length === 0) return <div className="card p-6 text-ink-soft">{empty}</div>;
  return (
    <SeenInFeed>
      <FeedVideos watch={posts.map((post) => post.id).join(" ")}>
        <ol className="space-y-3">
          {posts.map((post, index) => (
            <Fragment key={post.id}>
              <li>
                <PostCard post={post} now={now} saved={saved?.has(post.id)} pinned={post.id === pinnedId} />
              </li>
              {/* (something else the feed has, after this post: a newsroom's story on Home) */}
              {between?.has(index) ? <li key={between.get(index)!.key}>{between.get(index)!.card}</li> : null}
            </Fragment>
          ))}
        </ol>
      </FeedVideos>
    </SeenInFeed>
  );
}
