// The posts with a hashtag (lib/tags.ts, lib/discovery.ts): "#flood" in a post leads here. Newest first; what the
// reader muted stays out. For reading: the website shows it too.
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PostList } from "@/components/post-card";
import { postsTagged } from "@/lib/discovery";
import { savedAmong } from "@/lib/saves";
import { getViewer } from "@/lib/session";
import { normalTag } from "@/lib/tags";

export const dynamic = "force-dynamic";

/** The tag asked for, if it can be one. */
function tagOf(raw: string): string | null {
  const tag = normalTag(decodeURIComponent(raw).replace(/^#/, ""));
  return /^[\p{L}\p{N}_]{2,40}$/u.test(tag) && !/^\d+$/.test(tag) ? tag : null;
}

export async function generateMetadata({ params }: PageProps<"/tag/[tag]">): Promise<Metadata> {
  const tag = tagOf((await params).tag);
  return { title: tag ? `#${tag}` : "Not found" };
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
