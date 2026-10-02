// The moderators' queue: open flags, oldest first. Moderators and administrators only. Each decision needs a reason,
// and the reason is public.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { resolveFlagAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { db } from "@/lib/db";
import { excerpt, fullDate } from "@/lib/format";
import { REMOVAL_LABEL, type RemovalReason } from "@/lib/moderation";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Moderation" };
export const dynamic = "force-dynamic";

export default async function ModerationPage() {
  const viewer = await requireViewer("/moderation");
  if (viewer.role !== "MODERATOR" && viewer.role !== "ADMIN") notFound();
  const flags = await db.flag.findMany({
    where: { status: "OPEN" },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: {
      id: true,
      kind: true,
      reason: true,
      createdAt: true,
      raisedBy: { select: { username: true } },
      post: { select: { id: true, rootId: true, headline: true, body: true } },
      factCheck: { select: { version: true, claim: { select: { id: true, text: true, postId: true } } } },
    },
  });

  return (
    <div className="max-w-3xl">
      <h1 className="headline text-3xl">Moderation</h1>
      <p className="mt-2 text-ink-soft">
        {flags.length ? `${flags.length} open ${flags.length === 1 ? "flag" : "flags"}, oldest first.` : "No open flags."} A post is removed only under the four rules on the <Link href="/rules" className="link">rules page</Link>. Your reason is published.
      </p>
      <ol className="mt-5 space-y-4">
        {flags.map((flag) => (
          <li key={flag.id} className="card p-4">
            <p className="kicker">{flag.kind === "BREAKDOWN_WRONG" ? "A fact-check is said to be wrong" : `A post is reported: ${REMOVAL_LABEL[flag.kind as RemovalReason]}`}</p>
            {flag.factCheck ? (
              <p className="mt-2">
                The analysis (version {flag.factCheck.version}) of{" "}
                <Link href={`/post/${flag.factCheck.claim.postId}#claim-${flag.factCheck.claim.id}`} className="link">“{excerpt(flag.factCheck.claim.text, 140)}”</Link>
              </p>
            ) : flag.post ? (
              <p className="mt-2">
                <Link href={`/post/${flag.post.rootId ?? flag.post.id}${flag.post.rootId ? `#post-${flag.post.id}` : ""}`} className="link">{flag.post.headline || excerpt(flag.post.body, 140)}</Link>
              </p>
            ) : null}
            <p className="mt-2">“{flag.reason}”</p>
            <p className="mt-1 text-sm text-ink-soft">
              {fullDate(flag.createdAt)}
              {flag.raisedBy.username ? ` · @${flag.raisedBy.username}` : ""}
            </p>
            <ActionForm action={resolveFlagAction} submitLabel="Record the decision" className="mt-3" submitClassName="button button-small button-primary">
              <input type="hidden" name="flagId" value={flag.id} />
              <fieldset>
                <legend className="label">Decision</legend>
                <label className="mr-4 inline-flex items-center gap-2">
                  <input type="radio" name="decision" value="reject" defaultChecked /> {flag.kind === "BREAKDOWN_WRONG" ? "Not upheld: the analysis stands" : "Not upheld: the post stays"}
                </label>
                <label className="inline-flex items-center gap-2">
                  <input type="radio" name="decision" value="uphold" /> {flag.kind === "BREAKDOWN_WRONG" ? "Upheld: withdraw the analysis" : "Upheld: remove the post"}
                </label>
              </fieldset>
              <label htmlFor={`why-${flag.id}`} className="label mt-3">Why? (published)</label>
              <textarea id={`why-${flag.id}`} name="resolution" required minLength={10} maxLength={1000} rows={2} className="field" />
            </ActionForm>
          </li>
        ))}
      </ol>
    </div>
  );
}
