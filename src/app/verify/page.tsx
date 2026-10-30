// The verifiers' queue (the owner's spec, 29 October 2026: "a verification queue"): appeals waiting, then recent reports
// nobody has decided on, the most witnessed first (lib/posts/verification.ts). Each opens on its post's Context, where it
// is labelled and an appeal is decided. For verifiers only (given by scripts/set-verifier.ts; moderators and
// administrators are verifiers too).
import type { Metadata } from "next";
import Link from "next/link";

import { ClaimSummary } from "@/components/claims/badge";
import { StatusLabel } from "@/components/posts/status-label";
import { requireViewer } from "@/lib/accounts/session";
import { verificationQueue, verifierPhrase, viewerVerifies } from "@/lib/posts/verification";
import { excerpt, fullDate, plural, timeAgo } from "@/lib/site/format";

export const metadata: Metadata = { title: "Verification queue" };
export const dynamic = "force-dynamic";

export default async function VerifyPage() {
  const viewer = await requireViewer("/verify");
  const kind = await viewerVerifies(viewer);
  if (!kind) {
    return (
      <div className="max-w-2xl">
        <h1 className="headline text-3xl">Verification queue</h1>
        <p className="mt-3">This page is for verifiers: trained reviewers, trusted members of the community and partner newsrooms.</p>
      </div>
    );
  }
  const now = new Date();
  const { appeals, waiting } = await verificationQueue(now);
  return (
    <div className="max-w-3xl">
      <h1 className="headline text-3xl">Verification queue</h1>
      <p className="hint mt-1">You verify as {/^[aeiou]/i.test(verifierPhrase(kind)) ? "an" : "a"} {verifierPhrase(kind)}. Open a post to label it: say what you checked, and link the sources. Nobody labels their own post.</p>

      <section aria-labelledby="appeals-title" className="mt-6">
        <h2 id="appeals-title" className="headline text-2xl">Appeals{appeals.length ? ` (${appeals.length})` : ""}</h2>
        {appeals.length ? (
          <ol className="mt-3 space-y-3">
            {appeals.map((appeal) => (
              <li key={appeal.id} className="card p-4" data-appeal={appeal.id}>
                <p className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
                  <StatusLabel status={appeal.post.status} />
                  Appealed by {appeal.post.author.username ? `@${appeal.post.author.username}` : "its reporter"}, {timeAgo(appeal.createdAt, now)}
                </p>
                <p className="headline mt-2 text-lg">
                  <Link href={`/post/${appeal.post.id}#context`} className="hover:underline">{appeal.post.headline || excerpt(appeal.post.body, 90)}</Link>
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm">“{excerpt(appeal.reason, 300)}”</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-ink-soft">No appeal is waiting.</p>
        )}
      </section>

      <section aria-labelledby="waiting-title" className="mt-8">
        <h2 id="waiting-title" className="headline text-2xl">Reports to check</h2>
        <p className="hint mt-1">From the last two weeks, Unverified or Disputed, with no verifier&apos;s decision. Those the most people say they saw come first; that puts them before you, and never decides their label.</p>
        {waiting.length ? (
          <ol className="mt-3 space-y-3">
            {waiting.map((post) => (
              <li key={post.id} className="card p-4" data-waiting={post.id}>
                <p className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
                  <StatusLabel status={post.status} />
                  {post.location ? `${post.location.name} · ` : ""}
                  <time dateTime={post.createdAt.toISOString()} title={fullDate(post.createdAt)}>{timeAgo(post.createdAt, now)}</time>
                  {post._count.votes ? ` · ${plural(post._count.votes, "witness", "witnesses")}` : ""}
                </p>
                <p className="headline mt-2 text-lg">
                  <Link href={`/post/${post.id}#context`} className="hover:underline">{post.headline || excerpt(post.body, 90)}</Link>
                </p>
                {post.claims.length ? <div className="mt-2"><ClaimSummary claims={post.claims} /></div> : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-ink-soft">Nothing is waiting.</p>
        )}
      </section>
    </div>
  );
}
