// The moderators' queue: open flags, oldest first. Moderators and administrators only. Each decision needs a reason,
// and the reason is public.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { resolveFlagAction } from "@/app/actions";
import { ActionForm } from "@/components/shell/action-form";
import { db } from "@/lib/db";
import { excerpt, fullDate } from "@/lib/site/format";
import { REMOVAL_LABEL, type RemovalReason } from "@/lib/moderation";
import { requireViewer } from "@/lib/accounts/session";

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
      message: { select: { body: true, sharedTitle: true, sharedUrl: true, mediaId: true, media: { select: { kind: true } }, createdAt: true, sender: { select: { username: true } } } },
      factCheck: { select: { version: true, claim: { select: { id: true, text: true, postId: true } } } },
    },
  });

  return (
    <div className="max-w-3xl">
      <h1 className="headline text-3xl">Moderation</h1>
      <p className="mt-2 text-ink-soft">
        {flags.length ? `${flags.length} open ${flags.length === 1 ? "flag" : "flags"}, oldest first.` : "No open flags."} A post is removed only under the four rules on the <Link href="/rules" className="link">rules page</Link>.
      </p>
      <ol className="mt-5 space-y-4">
        {flags.map((flag) => (
          <li key={flag.id} className="card p-4">
            <p className="kicker">{flag.kind === "BREAKDOWN_WRONG" ? "A fact-check is said to be wrong" : flag.kind === "MISLEADING" ? "A post is said to be false or misleading (its claims are being checked again)" : `${flag.message ? "A message" : "A post"} is reported: ${REMOVAL_LABEL[flag.kind as RemovalReason]}`}</p>
            {flag.factCheck ? (
              <p className="mt-2">
                The analysis (version {flag.factCheck.version}) of{" "}
                <Link href={`/post/${flag.factCheck.claim.postId}#claim-${flag.factCheck.claim.id}`} className="link">“{excerpt(flag.factCheck.claim.text, 140)}”</Link>
              </p>
            ) : flag.message ? (
              <div className="mt-2 rounded-lg border border-rule-strong bg-raised p-3">
                <p className="text-xs text-ink-soft">A private message from @{flag.message.sender.username ?? "someone"}, {fullDate(flag.message.createdAt)}. Shown to moderators because someone in the conversation reported it; nothing else of the conversation is.</p>
                {flag.message.body ? <p className="mt-1 whitespace-pre-wrap">{flag.message.body}</p> : null}
                {flag.message.sharedTitle ? <p className="mt-1 text-sm">Shared: {flag.message.sharedTitle} ({flag.message.sharedUrl})</p> : null}
                {flag.message.mediaId && flag.message.media?.kind === "AUDIO" ? (
                  <audio src={`/media/${flag.message.mediaId}`} controls preload="metadata" className="mt-2" aria-label="The voice message reported" />
                ) : flag.message.mediaId && flag.message.media?.kind === "VIDEO" ? (
                  <video src={`/media/${flag.message.mediaId}`} controls preload="metadata" className="mt-2 max-h-64 rounded border border-rule" aria-label="The video in the reported message" />
                ) : flag.message.mediaId ? (
                  // eslint-disable-next-line @next/next/no-img-element -- the reported photo, for the moderator to judge
                  <img src={`/media/${flag.message.mediaId}`} alt="The photo in the reported message" className="mt-2 max-h-64 rounded border border-rule" />
                ) : null}
              </div>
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
                  <input type="radio" name="decision" value="reject" defaultChecked /> {flag.kind === "BREAKDOWN_WRONG" ? "Not upheld: the analysis stands" : flag.kind === "MISLEADING" ? "Not upheld: no context is added" : flag.message ? "Not upheld: the message stays" : "Not upheld: the post stays"}
                </label>
                <label className="inline-flex items-center gap-2">
                  <input type="radio" name="decision" value="uphold" /> {flag.kind === "BREAKDOWN_WRONG" ? "Upheld: withdraw the analysis" : flag.kind === "MISLEADING" ? "Upheld: show the reason below with the post, as context (it stays up)" : flag.message ? "Upheld: remove the message" : "Upheld: remove the post"}
                </label>
              </fieldset>
              <label htmlFor={`why-${flag.id}`} className="label mt-3">Why?{flag.kind === "BREAKDOWN_WRONG" ? " (published)" : flag.message ? " (not published)" : " (published if upheld)"}</label>
              <textarea id={`why-${flag.id}`} name="resolution" required minLength={10} maxLength={1000} rows={2} className="field" />
            </ActionForm>
          </li>
        ))}
      </ol>
    </div>
  );
}
