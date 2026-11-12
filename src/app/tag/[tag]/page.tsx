// The posts with a hashtag (lib/posts/tags.ts, lib/search/discovery.ts): "#flood" in a post leads here. Newest first; what the
// reader muted stays out. For reading: the website shows it too.
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PostList } from "@/components/posts/post-card";
import { taggedPage } from "@/lib/search/discovery";
import Link from "next/link";
import { MorePosts } from "@/components/feed/more-posts";
import { moreOfTag } from "@/app/feed-actions";
import { savedAmong } from "@/lib/posts/saves";
import { getViewer } from "@/lib/accounts/session";
import { tagOfAddress } from "@/lib/posts/tags";
import { FollowButton } from "@/components/people/follow-button";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/tag/[tag]">): Promise<Metadata> {
  const tag = tagOfAddress((await params).tag);
  // (its feed, for reader apps: ./rss/route.ts)
  return tag ? { title: `#${tag}`, alternates: { types: { "application/rss+xml": `/tag/${encodeURIComponent(tag)}/rss` } } } : { title: "Not found" };
}

export default async function TagPage({ params, searchParams }: PageProps<"/tag/[tag]">) {
  const tag = tagOfAddress((await params).tag);
  if (!tag) notFound();
  const asked = (await searchParams).page;
  const page = Math.max(0, Number(Array.isArray(asked) ? asked[0] : asked) || 0);
  const viewer = await getViewer();
  const now = new Date();
  const [found, follow] = await Promise.all([taggedPage(tag, viewer?.id, page), viewer ? db.follow.findFirst({ where: { followerId: viewer.id, tag }, select: { id: true } }) : null]);
  const posts = found.posts;
  const here = `/tag/${encodeURIComponent(tag)}`;
  const saved = await savedAmong(viewer?.id, posts.map((post) => post.id));
  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="headline text-3xl">#{tag}</h1>
        {/* (followed, its new posts come into Following, as Instagram's and Mastodon's tags do: lib/posts/tags.ts) */}
        <FollowButton kind="tag" id={tag} following={Boolean(follow)} returnTo={`/tag/${encodeURIComponent(tag)}`} what={`#${tag}`} />
      </div>
      <div className="mt-6">
        <PostList posts={posts} now={now} saved={saved} empty={`No post has #${tag} yet.`} emptyPeeper="confused" />
      </div>
      {/* (the pages after the first come in as the reader scrolls: components/feed/more-posts.tsx) */}
      {page === 0 && found.more ? (
        <MorePosts key={now.toISOString()} loadAction={moreOfTag.bind(null, tag)} href={here} />
      ) : page > 0 ? (
        <nav aria-label="Pages" className="mt-6 flex justify-between">
          <Link href={page > 1 ? `${here}?page=${page - 1}` : here} className="button">Newer</Link>
          {found.more ? <Link href={`${here}?page=${page + 1}`} className="button">Older</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
