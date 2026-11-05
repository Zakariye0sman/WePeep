// The posts with a hashtag (lib/posts/tags.ts, lib/search/discovery.ts): "#flood" in a post leads here. Newest first; what the
// reader muted stays out. For reading: the website shows it too.
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PostList } from "@/components/posts/post-card";
import { postsTagged } from "@/lib/search/discovery";
import { savedAmong } from "@/lib/posts/saves";
import { getViewer } from "@/lib/accounts/session";
import { normalTag } from "@/lib/posts/tags";

export const dynamic = "force-dynamic";

/** The tag asked for, if it can be one. */
function tagOf(raw: string): string | null {
  const tag = normalTag(decodeURIComponent(raw).replace(/^#/, ""));
  return /^[\p{L}\p{N}_]{2,40}$/u.test(tag) && !/^\d+$/.test(tag) ? tag : null;
}

export async function generateMetadata({ params }: PageProps<"/tag/[tag]">): Promise<Metadata> {
  const tag = tagOf((await params).tag);
  // (its feed, for reader apps: ./rss/route.ts)
  return tag ? { title: `#${tag}`, alternates: { types: { "application/rss+xml": `/tag/${encodeURIComponent(tag)}/rss` } } } : { title: "Not found" };
}

export default async function TagPage({ params }: PageProps<"/tag/[tag]">) {
  const tag = tagOf((await params).tag);
  if (!tag) notFound();
  const viewer = await getViewer();
  const posts = await postsTagged(tag, viewer?.id);
  const saved = await savedAmong(viewer?.id, posts.map((post) => post.id));
  return (
    <div className="max-w-3xl">
      <h1 className="headline text-3xl">#{tag}</h1>
      <div className="mt-5">
        <PostList posts={posts} now={new Date()} saved={saved} empty={`No post has #${tag} yet.`} />
      </div>
    </div>
  );
}
