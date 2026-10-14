// A post as it appears in a feed. The badges on its claims come first; likes and replies are shown small, last, and
// play no part in where the card sits.
import Link from "next/link";

import { InlineAvatar } from "@/components/avatar";
import { ClaimSummary } from "@/components/badge";
import { FeedVideos } from "@/components/feed-videos";
import { excerpt, fullDate, placeWord, plural, postKind, timeAgo } from "@/lib/format";
import type { PostCard as Card } from "@/lib/posts/queries";

/** Who wrote it; with `picture`, their profile picture before the name. */
export function Byline({ author, picture = false }: { author: { username: string | null; displayName: string | null; avatarId?: string | null }; picture?: boolean }) {
  if (!author.username) return <span>A reporter</span>;
  return (
    <Link href={`/u/${author.username}`} className="font-semibold text-ink hover:underline">
      {picture ? <InlineAvatar person={author} /> : null}
      {author.displayName || `@${author.username}`}
    </Link>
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

export function PostCard({ post, now }: { post: Card; now: Date }) {
  const picture = post.media[0];
  return (
    <article className="card p-4">
      {post.repostedBy ? (
        <p className="mb-2 text-sm text-ink-soft">
          Reposted by <Byline author={post.repostedBy} />
        </p>
      ) : null}
      {/* What it is and where it is from, as people say it: "Footage from Mill Street", "Picture from the harbour". */}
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
      <div className="mt-2 flex gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="headline text-xl">
            <Link href={`/post/${post.id}`} className="hover:underline">
              {post.headline || excerpt(post.body, 90)}
            </Link>
          </h2>
          {post.headline ? <p className="mt-1 text-ink-soft">{excerpt(post.body, 200)}</p> : null}
        </div>
        {picture?.kind === "IMAGE" ? (
          // eslint-disable-next-line @next/next/no-img-element -- an uploaded file served by this site, already sized and stripped
          <img src={`/media/${picture.id}`} alt={picture.altText ?? ""} loading="lazy" className="h-20 w-20 shrink-0 rounded-lg border border-rule object-cover sm:h-24 sm:w-32" />
        ) : null}
      </div>
      {/* A video is on the card itself, whole (the owner's decision: not a square that only says "Video"). In front
          of the reader it plays by itself, without sound, as in the feeds people know (components/feed-videos.tsx);
          nothing is fetched but its first moments until then. */}
      {picture?.kind === "VIDEO" ? (
        <video
          data-feed-video
          src={`/media/${picture.id}#t=0.1`}
          controls
          muted
          loop
          playsInline
          preload="metadata"
          width={picture.width ?? undefined}
          height={picture.height ?? undefined}
          className="mt-3 h-auto max-h-[70vh] w-full rounded-lg border border-rule bg-black"
          aria-label={picture.altText ?? "Video"}
        />
      ) : null}
      <div className="mt-3">
        <ClaimSummary claims={post.claims} />
      </div>
      <p className="mt-3 text-sm text-ink-soft">
        <Byline author={post.author} picture /> · <Times createdAt={post.createdAt} eventAt={post.eventAt} now={now} />
      </p>
      <p className="mt-1 text-xs text-ink-soft">
        {plural(post._count.replies, "reply", "replies")} · {plural(post._count.votes, "like")}
      </p>
    </article>
  );
}

export function PostList({ posts, now, empty }: { posts: Card[]; now: Date; empty: React.ReactNode }) {
  if (posts.length === 0) return <div className="card p-6 text-ink-soft">{empty}</div>;
  return (
    <FeedVideos watch={posts.map((post) => post.id).join(" ")}>
      <ol className="space-y-3">
        {posts.map((post) => (
          <li key={post.id}>
            <PostCard post={post} now={now} />
          </li>
        ))}
      </ol>
    </FeedVideos>
  );
}
