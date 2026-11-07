// How a post spread (the owner's spec, 29 October 2026: "Original source chain: see where a video first appeared and how
// it spread"): where its footage first appeared, when someone else posted it first (lib/media/originals.ts), then who
// reposted and quoted it, in order. The private messages it was sent in are counted, never shown. On the post's own page
// since 5 November 2026 (fewer screens), worked out only when someone asks for it (?spread=1), as it costs a few lookups.
import { serverT } from "@/lib/site/i18n-server";
import Link from "next/link";

import { Byline } from "@/components/posts/post-card";
import { db } from "@/lib/db";
import { sourceChain } from "@/lib/media/originals";
import { hideWhoAndWhere } from "@/lib/posts/anonymous";
import { fullDate } from "@/lib/site/format";

type Step = { at: Date; key: string; said: React.ReactNode };

export async function HowItSpread({ id }: { id: string }) {
  const t = await serverT();
  // (an anonymous post is by nobody in particular: lib/posts/anonymous.ts)
  const post = hideWhoAndWhere(await db.post.findUnique({ where: { id }, select: { id: true, headline: true, body: true, createdAt: true, removedAt: true, anonymous: true, author: { select: { username: true, displayName: true } } } }), null);
  if (!post || post.removedAt) return null;
  const chain = await sourceChain(post.id);
  const steps: Step[] = [
    ...(chain.first
      ? [{ at: chain.first.createdAt, key: "first", said: <>{t("Its footage was first posted by")} <Byline author={chain.first.author} />{t(", in")} <Link href={`/post/${chain.first.id}`} className="link">{chain.first.headline || t("their post")}</Link></> }]
      : []),
    { at: post.createdAt, key: "this", said: <>{chain.first ? t("Posted again here by") : t("Posted by")} <Byline author={post.author} /></> },
    ...chain.reposts.map((repost, at) => ({ at: repost.createdAt, key: `repost-${at}`, said: <>{t("Reposted by")} <Byline author={repost.user} /></> })),
    ...chain.quotes.map((quote) => ({ at: quote.createdAt, key: quote.id, said: <>{t("Quoted by")} <Byline author={quote.author} />{t(", in")} <Link href={`/post/${quote.id}`} className="link">{t("their post")}</Link></> })),
  ].sort((one, other) => one.at.getTime() - other.at.getTime());

  return (
    <div id="spread" className="mt-2 scroll-mt-20">
      <p className="hint">{t("Where it first appeared, then each repost and quote, in order.")}{chain.first ? "" : t(" Nobody posted its footage on WePeop before this post.")}</p>
      <ol className="mt-3 space-y-3 border-l-2 border-rule pl-4">
        {steps.map((step) => (
          <li key={step.key} className="relative" data-step={step.key}>
            <span className="absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full bg-ink" aria-hidden="true" />
            <p className="text-sm">{step.said}</p>
            <p className="text-xs text-ink-soft"><time dateTime={step.at.toISOString()}>{fullDate(step.at)}</time></p>
          </li>
        ))}
      </ol>
      {chain.sentIn ? <p className="mt-4 text-sm text-ink-soft">{chain.sentIn === 1 ? t("Also sent in 1 private message, which only its sender and readers see.") : t("Also sent in {count} private messages, which only their senders and readers see.", { count: chain.sentIn })}</p> : null}
    </div>
  );
}
