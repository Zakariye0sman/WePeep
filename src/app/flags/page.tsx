// The public record: every flag on a fact-check Breakdown and how it was resolved, and every post removed and under
// which rule. Reports of posts that were not upheld are not listed (they would only point at the post reported).
import type { Metadata } from "next";
import Link from "next/link";

import { db } from "@/lib/db";
import { excerpt, fullDate } from "@/lib/format";
import { REMOVAL_LABEL, type RemovalReason } from "@/lib/moderation";

export const metadata: Metadata = { title: "Public record" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { OPEN: "Waiting to be looked at", UPHELD: "Upheld: the analysis was withdrawn", REJECTED: "Not upheld: the analysis stands" };

export default async function FlagsPage() {
  const [onBreakdowns, removals, contexts] = await Promise.all([
    db.flag.findMany({
      where: { kind: "BREAKDOWN_WRONG" },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        status: true,
        reason: true,
        resolution: true,
        createdAt: true,
        resolvedAt: true,
        raisedBy: { select: { username: true } },
        factCheck: { select: { version: true, claim: { select: { id: true, text: true, postId: true } } } },
      },
    }),
    db.post.findMany({
      where: { removedAt: { not: null }, removalReason: { not: null } },   // (a post its author deleted is not a moderator's decision)
      orderBy: { removedAt: "desc" },
      take: 100,
      select: { id: true, rootId: true, removedAt: true, removalReason: true, removalNote: true },
    }),
    // (context added to posts reported as false or misleading: they stay up, with it)
    db.post.findMany({ where: { contextNote: { not: null }, removedAt: null }, orderBy: { contextAt: "desc" }, take: 100, select: { id: true, rootId: true, contextNote: true, contextAt: true } }),
  ]);

  return (
    <div className="max-w-3xl space-y-10">
      <header>
        <h1 className="headline text-4xl">Public record</h1>
        <p className="mt-3 text-ink-soft">Moderation here is done in the open. This page lists every challenge to a fact-check and every removal, with the reason given.</p>
      </header>

      <section aria-labelledby="breakdown-flags">
        <h2 id="breakdown-flags" className="headline text-2xl">Flags on fact-checks</h2>
        {onBreakdowns.length ? (
          <ol className="mt-3 space-y-3">
            {onBreakdowns.map((flag) => (
              <li key={flag.id} className="card p-4">
                <p className="font-semibold">{STATUS[flag.status]}</p>
                {flag.factCheck ? (
                  <p className="mt-1 text-sm">
                    On the analysis (version {flag.factCheck.version}) of the claim{" "}
                    <Link href={`/post/${flag.factCheck.claim.postId}#claim-${flag.factCheck.claim.id}`} className="link">“{excerpt(flag.factCheck.claim.text, 120)}”</Link>
                  </p>
                ) : null}
                <p className="mt-2">“{flag.reason}”</p>
                <p className="mt-1 text-sm text-ink-soft">
                  Flagged {fullDate(flag.createdAt)}
                  {flag.raisedBy.username ? ` by @${flag.raisedBy.username}` : ""}
                </p>
                {flag.resolution ? (
                  <p className="mt-2 text-sm">
                    <strong>Moderator{flag.resolvedAt ? `, ${fullDate(flag.resolvedAt)}` : ""}:</strong> {flag.resolution}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-ink-soft">No fact-check has been flagged.</p>
        )}
      </section>

      <section aria-labelledby="removals">
        <h2 id="removals" className="headline text-2xl">Posts removed</h2>
        {removals.length ? (
          <ol className="mt-3 space-y-3">
            {removals.map((post) => (
              <li key={post.id} className="card p-4">
                <p className="font-semibold">{post.removalReason ? REMOVAL_LABEL[post.removalReason as RemovalReason] : "Reason not recorded"}</p>
                {post.removalNote ? <p className="mt-1">{post.removalNote}</p> : null}
                <p className="mt-1 text-sm text-ink-soft">
                  Removed {post.removedAt ? fullDate(post.removedAt) : ""} · <Link href={`/post/${post.rootId ?? post.id}${post.rootId ? `#post-${post.id}` : ""}`} className="link">where it was</Link>
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-ink-soft">No post has been removed.</p>
        )}
        <p className="hint mt-3">Posts are removed only under the four rules on the <Link href="/rules" className="link">rules page</Link>.</p>
      </section>

      <section aria-labelledby="contexts">
        <h2 id="contexts" className="headline text-2xl">Context added</h2>
        {contexts.length ? (
          <ol className="mt-3 space-y-3">
            {contexts.map((post) => (
              <li key={post.id} className="card p-4">
                <p>{post.contextNote}</p>
                <p className="mt-1 text-sm text-ink-soft">
                  Added {post.contextAt ? fullDate(post.contextAt) : ""} · <Link href={`/post/${post.rootId ?? post.id}${post.rootId ? `#post-${post.id}` : ""}`} className="link">the post</Link>
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-ink-soft">No context has been added to a post.</p>
        )}
        <p className="hint mt-3">A post reported as false or misleading is never taken down for it: its claims are checked again, and a moderator who upholds the report adds context, shown with the post.</p>
      </section>
    </div>
  );
}
