// What a person saved to find again (lib/saves.ts), the latest saved first. Only they see it. In the app only.
import type { Metadata } from "next";
import Link from "next/link";

import { PostList } from "@/components/post-card";
import { savedPosts } from "@/lib/saves";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Saved posts" };
export const dynamic = "force-dynamic";

export default async function SavedPage({ searchParams }: PageProps<"/saved">) {
  const viewer = await requireViewer("/saved");
  const query = await searchParams;
  const page = Math.max(0, Number(Array.isArray(query.page) ? query.page[0] : query.page) || 0);
  const { posts, hasMore } = await savedPosts(viewer.id, page);
  return (
    <div className="max-w-3xl">
      <h1 className="headline text-3xl app:sr-only">Saved posts</h1>
      <div className="mt-4 app:mt-0">
        <PostList posts={posts} now={new Date()} saved={new Set(posts.map((post) => post.id))} empty="Nothing saved yet." />
      </div>
      {page > 0 || hasMore ? (
        <nav aria-label="Pages" className="mt-6 flex justify-between">
          {page > 0 ? <Link href={`/saved?page=${page - 1}`} className="button">Newer</Link> : <span />}
          {hasMore ? <Link href={`/saved?page=${page + 1}`} className="button">Older</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
