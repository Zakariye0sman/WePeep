// A post as it appears in a feed. The badges on its claims come first; likes and replies are shown small, last, and
// play no part in where the card sits.
import Link from "next/link";

import { ClaimSummary } from "@/components/badge";
import { excerpt, fullDate, plural, POST_TYPE_LABEL, timeAgo } from "@/lib/format";
import type { PostCard as Card } from "@/lib/posts/queries";

export function Byline({ author }: { author: { username: string | null; displayName: string | null } }) {
  if (!author.username) return <span>A reporter</span>;
  return (
    <Link href={`/u/${author.username}`} className="font-semibold text-ink hover:underline">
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
      <p className="kicker flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>{POST_TYPE_LABEL[post.type]}</span>
        {post.location ? (
          <Link href={`/local/${post.location.slug}`} className="hover:text-ink hover:underline">
            {post.location.name}
          </Link>
        ) : null}
        {post.topic ? (
          <Link href={`/debate?topic=${post.topic.slug}`} className="hover:text-ink hover:underline">
            {post.topic.name}
          </Link>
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
        ) : picture?.kind === "VIDEO" ? (
          <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-rule bg-raised text-sm font-semibold text-ink-soft sm:h-24 sm:w-32">Video</span>
        ) : null}
      </div>
      <div className="mt-3">
        <ClaimSummary claims={post.claims} />
      </div>
      <p className="mt-3 text-sm text-ink-soft">
        <Byline author={post.author} /> · <Times createdAt={post.createdAt} eventAt={post.eventAt} now={now} />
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
    <ol className="space-y-3">
      {posts.map((post) => (
        <li key={post.id}>
          <PostCard post={post} now={now} />
        </li>
      ))}
    </ol>
  );
}
