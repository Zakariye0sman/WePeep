"use client";

// The post a post quotes (the owner's list, 15 October 2026: "Quote posts"), shown inside it as a small card: who wrote
// it, its headline or the start of what it says, its first picture, and a link to it. A quoted post taken down, or
// deleted, is said to be so in its place; nothing of it is shown. Nor is one by someone the reader muted or blocked.
import Link from "next/link";

import { InlineAvatar } from "@/components/people/avatar";
import { useViewer } from "@/components/shell/signed-in";
import { excerpt } from "@/lib/site/format";

export type QuotedCard = {
  id: string;
  headline: string | null;
  body: string;
  removedAt: Date | null;
  clip: boolean;
  /** Marked upsetting to see: its picture is blurred here (its own page covers it, tap to view). */
  sensitive?: boolean;
  author: { id: string; username: string | null; displayName: string | null; avatarId: string | null };
  media: { id: string; kind: string; altText: string | null }[];
};

export function QuotedPost({ post, quoted }: { post: QuotedCard | null; quoted: boolean }) {
  const viewer = useViewer();
  if (!quoted) return null;
  const gone = !post ? "The post this quoted was deleted." : post.removedAt ? "The post this quoted was taken down." : viewer?.quiet.includes(post.author.id) ? "It quotes a post by someone you muted or blocked." : null;
  if (gone || !post) return <p className="mt-3 rounded-lg border border-dashed border-rule-strong p-3 text-sm text-ink-soft">{gone}</p>;
  const picture = post.media.find((file) => file.kind === "IMAGE");
  const who = post.author.displayName || (post.author.username ? `@${post.author.username}` : "A reporter");
  return (
    <Link href={`/post/${post.id}`} className="mt-3 flex gap-3 rounded-2xl bg-surface p-3 hover:bg-surface" data-quoted={post.id}>
      <span className="min-w-0 flex-1">
        <span className="flex items-center text-sm font-semibold">
          <InlineAvatar person={post.author} />
          <span className="truncate">{who}</span>
        </span>
        <span className="mt-1 block text-sm leading-snug">{post.headline || excerpt(post.body, 160)}</span>
        {post.media.some((file) => file.kind === "VIDEO") ? <span className="mt-1 block text-xs text-ink-soft">{post.clip ? "Clip" : "Video"}</span> : null}
      </span>
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element -- an uploaded picture served by this site, already small and stripped
        <img src={`/media/${picture.id}/small`} alt={post.sensitive ? "" : picture.altText ?? ""} loading="lazy" className={`h-16 w-16 shrink-0 rounded-md border border-rule object-cover ${post.sensitive ? "blur-md" : ""}`} data-covered={post.sensitive ? "" : undefined} />
      ) : null}
    </Link>
  );
}
