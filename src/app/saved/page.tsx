// What a person saved to find again (lib/posts/saves.ts), the latest saved first, and the folders they keep it in: one folder
// at a time, or all. Only they see it. In the app only. Under it, since 5 November 2026 (fewer screens), what this phone
// opened and watched (components/posts/watched.tsx): kept on the phone and nowhere else.
import type { Metadata } from "next";
import Link from "next/link";

import { removeFolderAction } from "@/app/actions";
import { FeedVideos } from "@/components/feed/feed-videos";
import { PostCard, PostList } from "@/components/posts/post-card";
import { SaveFolderPicker } from "@/components/posts/save-folder-picker";
import { WatchHistory } from "@/components/posts/watched";
import { foldersOf, likedPosts, savedPosts } from "@/lib/posts/saves";
import { serverT } from "@/lib/site/i18n-server";
import { requireViewer } from "@/lib/accounts/session";
import { EmptyState } from "@/components/shell/empty-state";

export const metadata: Metadata = { title: "Saved posts" };
export const dynamic = "force-dynamic";

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function SavedPage({ searchParams }: PageProps<"/saved">) {
  const viewer = await requireViewer("/saved");
  const query = await searchParams;
  const page = Math.max(0, Number(one(query.page)) || 0);
  const t = await serverT();
  // (Saved, or what they liked: two tabs of one screen, as Instagram keeps both in one place)
  const liked = one(query.view) === "liked";
  const tabs = (
    <nav aria-label={t("Saved or liked")} className="-mx-4 flex border-b border-rule px-4" data-saved-tabs>
      <Link href="/saved" className="tab" aria-current={liked ? undefined : "page"}>{t("Saved")}</Link>
      <Link href="/saved?view=liked" className="tab" aria-current={liked ? "page" : undefined}>{t("Liked")}</Link>
    </nav>
  );
  if (liked) {
    const { posts: likedOnes, hasMore: moreLiked } = await likedPosts(viewer.id, page);
    const at = (to: number) => `/saved?view=liked${to ? `&page=${to}` : ""}`;
    return (
      <div className="max-w-3xl">
        <h1 className="headline text-3xl app:sr-only">{t("Liked")}</h1>
        {tabs}
        <div className="mt-2">
          <PostList posts={likedOnes} now={new Date()} empty={t("No liked posts yet. Only you see this list.")} emptyIcon="heart" emptyPeeper="curious" />
        </div>
        {page > 0 || moreLiked ? (
          <nav aria-label="Pages" className="mt-6 flex justify-between">
            {page > 0 ? <Link href={at(page - 1)} className="button">{t("Newer")}</Link> : <span />}
            {moreLiked ? <Link href={at(page + 1)} className="button">{t("Older")}</Link> : <span />}
          </nav>
        ) : null}
      </div>
    );
  }
  const folders = await foldersOf(viewer.id);
  const chosen = folders.find((folder) => folder.name === one(query.folder))?.name ?? null;
  const { posts, folderOf, hasMore } = await savedPosts(viewer.id, page, chosen);
  const now = new Date();
  const pageAt = (to: number) => `/saved?${new URLSearchParams({ ...(chosen ? { folder: chosen } : {}), page: String(to) })}`;
  const chip = (on: boolean) => `shrink-0 rounded-full border-2 px-3 py-1 text-sm font-semibold ${on ? "border-brand text-brand-ink" : "border-transparent text-ink-soft"}`;

  return (
    <div className="max-w-3xl">
      <h1 className="headline text-3xl app:sr-only">Saved posts</h1>
      {tabs}
      {/* (components/posts/offline-saved.tsx: the latest of them, kept on the phone) */}
      <p className="hint hidden app:block" data-offline-hint>You can read these on this phone with no connection.</p>
      {folders.length ? (
        <nav aria-label="Folders" className="mt-3 flex gap-2 overflow-x-auto pb-1 app:mt-0">
          <Link href="/saved" aria-current={chosen ? undefined : "page"} className={chip(!chosen)}>All</Link>
          {folders.map((folder) => (
            <Link key={folder.name} href={`/saved?folder=${encodeURIComponent(folder.name)}`} aria-current={chosen === folder.name ? "page" : undefined} className={chip(chosen === folder.name)}>
              {folder.name} <span className="font-normal">{folder.count}</span>
            </Link>
          ))}
        </nav>
      ) : null}
      <div className="mt-4 app:mt-2">
        {posts.length === 0 ? (
          <EmptyState icon="bookmark" peeper="curious" action={{ href: "/", label: "Look around" }}>Nothing saved yet.</EmptyState>
        ) : (
          <FeedVideos watch={posts.map((post) => post.id).join(" ")}>
            <ol className="space-y-3">
              {posts.map((post) => (
                <li key={post.id}>
                  <PostCard post={post} now={now} saved />
                  <SaveFolderPicker postId={post.id} folder={folderOf[post.id] ?? null} folders={folders.map((folder) => folder.name)} />
                </li>
              ))}
            </ol>
          </FeedVideos>
        )}
      </div>
      {page > 0 || hasMore ? (
        <nav aria-label="Pages" className="mt-6 flex justify-between">
          {page > 0 ? <Link href={pageAt(page - 1)} className="button">Newer</Link> : <span />}
          {hasMore ? <Link href={pageAt(page + 1)} className="button">Older</Link> : <span />}
        </nav>
      ) : null}
      {chosen ? (
        <form action={removeFolderAction} className="mt-6">
          <input type="hidden" name="folder" value={chosen} />
          <button type="submit" className="button button-small button-quiet">Take this folder away (its posts stay saved)</button>
        </form>
      ) : null}
      <section id="watched" aria-labelledby="watched-title" className="mt-8 scroll-mt-20">
        <h2 id="watched-title" className="headline text-xl">Watched on this phone</h2>
        <p className="mt-1 text-ink-soft">Kept on this phone only, for 60 days. WePeep never sees it.</p>
        <WatchHistory />
      </section>
    </div>
  );
}
