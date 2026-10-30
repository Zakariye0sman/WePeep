// How a post spread (the owner's spec, 29 October 2026: "Original source chain: see where a video first appeared and how
// it spread"): where its footage first appeared, when someone else posted it first (lib/media/originals.ts), then who
// reposted and quoted it, in order. The private messages it was sent in are counted, never shown.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Byline } from "@/components/posts/post-card";
import { db } from "@/lib/db";
import { sourceChain } from "@/lib/media/originals";
import { hideWhoAndWhere } from "@/lib/posts/anonymous";
import { excerpt, fullDate, plural } from "@/lib/site/format";

export const metadata: Metadata = { title: "How it spread" };
export const dynamic = "force-dynamic";

type Step = { at: Date; key: string; said: React.ReactNode };

export default async function SourcePage({ params }: PageProps<"/post/[id]/source">) {
  const { id } = await params;
  // (an anonymous post is by nobody in particular: lib/posts/anonymous.ts)
  const post = hideWhoAndWhere(await db.post.findUnique({ where: { id }, select: { id: true, headline: true, body: true, createdAt: true, removedAt: true, anonymous: true, author: { select: { username: true, displayName: true } } } }), null);
  if (!post || post.removedAt) notFound();
  const chain = await sourceChain(post.id);
  const title = post.headline || excerpt(post.body, 90);
  const steps: Step[] = [
    ...(chain.first
      ? [{ at: chain.first.createdAt, key: "first", said: <>Its footage was first posted by <Byline author={chain.first.author} />, in <Link href={`/post/${chain.first.id}`} className="link">{chain.first.headline || "their post"}</Link></> }]
      : []),
    { at: post.createdAt, key: "this", said: <>{chain.first ? "Posted again here" : "Posted"} by <Byline author={post.author} /></> },
    ...chain.reposts.map((repost, at) => ({ at: repost.createdAt, key: `repost-${at}`, said: <>Reposted by <Byline author={repost.user} /></> })),
    ...chain.quotes.map((quote) => ({ at: quote.createdAt, key: quote.id, said: <>Quoted by <Byline author={quote.author} />, in <Link href={`/post/${quote.id}`} className="link">their post</Link></> })),
  ].sort((one, other) => one.at.getTime() - other.at.getTime());

  return (
    <div className="max-w-2xl">
      <p className="text-sm">
        <Link href={`/post/${post.id}`} className="link">← {title}</Link>
      </p>
      <h1 className="headline mt-3 text-3xl">How it spread</h1>
      <p className="hint mt-1">Where it first appeared, then each repost and quote, in order.{chain.first ? "" : " Nobody posted its footage on Prosophic before this post."}</p>
      <ol className="mt-5 space-y-3 border-l-2 border-rule pl-4">
        {steps.map((step) => (
          <li key={step.key} className="relative" data-step={step.key}>
            <span className="absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full bg-ink" aria-hidden="true" />
            <p className="text-sm">{step.said}</p>
            <p className="text-xs text-ink-soft"><time dateTime={step.at.toISOString()}>{fullDate(step.at)}</time></p>
          </li>
        ))}
      </ol>
      {chain.sentIn ? <p className="mt-4 text-sm text-ink-soft">Also sent in {plural(chain.sentIn, "private message")}, which only their senders and readers see.</p> : null}
    </div>
  );
}
