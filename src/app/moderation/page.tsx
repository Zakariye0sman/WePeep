// The moderators' queue: open flags, oldest first; then complaints from people a post concerns (lib/safety/complaints.ts).
// Moderators and administrators only. Each decision needs a reason, and the reason is public. Who posted an anonymous
// post is said here, to moderators only (lib/posts/anonymous.ts).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { childSafetyReportAction, decideComplaintAction, decideNearCopyAction, resolveFlagAction } from "@/app/actions";
import { COMPLAINT_KINDS, copyrightStrikes, COUNTER_NOTICE_WORDS, type Statements } from "@/lib/safety/complaints";
import { CYBERTIPLINE, reportsToMake } from "@/lib/safety/child-safety";
import { recentErrors } from "@/lib/site/errors";
import { CAMPAIGN_HOURS, CAMPAIGN_PEOPLE, coordinatedGroups } from "@/lib/moderation/campaigns";
import { confirmingTogether, LOOK_DAYS, SHARED_POSTS, WINDOW_MINUTES } from "@/lib/moderation/coordination";
import { nearCopiesCredited, nearCopiesToDecide } from "@/lib/media/near-copies";
import { ActionForm } from "@/components/shell/action-form";
import { db } from "@/lib/db";
import { excerpt, fullDate } from "@/lib/site/format";
import { REMOVAL_LABEL, type RemovalReason } from "@/lib/moderation";
import { requireViewer } from "@/lib/accounts/session";

export const metadata: Metadata = { title: "Moderation" };
export const dynamic = "force-dynamic";

/** One of two files that look alike: its picture and its post. */
function CopySide({ label, file }: { label: string; file: { id: string; post: { id: string; headline: string | null; body: string; createdAt: Date } | null } }) {
  if (!file.post) return null;
  return (
    <Link href={`/post/${file.post.id}`} className="block hover:underline">
      <span className="font-semibold">{label}</span>, {fullDate(file.post.createdAt)}
      {/* eslint-disable-next-line @next/next/no-img-element -- the small picture the site makes of an upload */}
      <img src={`/media/${file.id}/small`} alt="" loading="lazy" className="mt-1 aspect-video w-full rounded bg-rule object-cover" />
      <span className="mt-1 block">{excerpt(file.post.headline || file.post.body, 90)}</span>
    </Link>
  );
}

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
      post: { select: { id: true, rootId: true, headline: true, body: true, anonymous: true, author: { select: { username: true } } } },
      message: { select: { body: true, sharedTitle: true, sharedUrl: true, mediaId: true, media: { select: { kind: true } }, createdAt: true, sender: { select: { username: true } } } },
      factCheck: { select: { version: true, claim: { select: { id: true, text: true, postId: true } } } },
    },
  });
  // (the same words or link from several accounts: for moderators to look at; nothing happens by itself)
  const campaigns = await coordinatedGroups();
  // (accounts that say "I saw this too" on the same reports, minutes apart, again and again: lib/moderation/coordination.ts)
  const confirming = await confirmingTogether();
  const [nearCopies, creditedCopies] = await Promise.all([nearCopiesToDecide(viewer.id), nearCopiesCredited(viewer.id)]);
  // (those the law puts a clock on first, soonest due: an intimate image's 48 hours, a counter-notice's days)
  const complaints = await db.complaint.findMany({
    where: { status: "OPEN" },
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    take: 100,
    select: { id: true, kind: true, name: true, contact: true, details: true, replyText: true, statements: true, dueAt: true, createdAt: true, post: { select: { id: true, headline: true, body: true, anonymous: true, sensitive: true, authorId: true, author: { select: { username: true } } } } },
  });
  const strikes = new Map(await Promise.all([...new Set(complaints.filter((one) => one.kind === "COPYRIGHT" || one.kind === "COUNTER_NOTICE").map((one) => one.post.authorId))].map(async (authorId) => [authorId, await copyrightStrikes(authorId)] as const)));
  const toReport = await reportsToMake();
  // (the site's own errors: for administrators, who are told of each new kind)
  const errors = viewer.role === "ADMIN" ? await recentErrors() : [];
  const now = new Date();

  return (
    <div className="max-w-3xl">
      <h1 className="headline text-3xl">Moderation</h1>
      <p className="mt-2 text-ink-soft">
        {flags.length ? `${flags.length} open ${flags.length === 1 ? "flag" : "flags"}, oldest first.` : "No open flags."} A post is removed only under the five rules on the <Link href="/help#rules" className="link">rules page</Link>.
      </p>
      <ol className="mt-6 space-y-4">
        {flags.map((flag) => (
          <li key={flag.id} className="card p-4">
            <p className="kicker">{flag.kind === "BREAKDOWN_WRONG" ? "A fact-check is said to be wrong" : flag.kind === "MISLEADING" ? "A post is said to be false or misleading (its claims are being checked again)" : `${flag.message ? "A message" : "A post"} is reported: ${REMOVAL_LABEL[flag.kind as RemovalReason]}`}</p>
            {flag.factCheck ? (
              <p className="mt-2">
                The analysis (version {flag.factCheck.version}) of{" "}
                <Link href={`/post/${flag.factCheck.claim.postId}#claim-${flag.factCheck.claim.id}`} className="link">“{excerpt(flag.factCheck.claim.text, 140)}”</Link>
              </p>
            ) : flag.message ? (
              <div className="mt-2 rounded-2xl bg-surface p-3">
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
                {flag.post.anonymous ? <span className="block text-sm text-ink-soft">Posted anonymously by @{flag.post.author.username ?? "someone"} (moderators only)</span> : null}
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

      <h2 id="campaigns" className="headline mt-8 scroll-mt-20 text-2xl">Possible coordinated posting</h2>
      <p className="mt-2 text-ink-soft">{campaigns.length ? `${campaigns.length} found in the last ${CAMPAIGN_HOURS} hours.` : "None found in the last two days."} The same words or the same link from {CAMPAIGN_PEOPLE} or more accounts. People often share the same news: this is only where to look, and nothing happens by itself.</p>
      <ul className="mt-3 space-y-3" data-campaigns>
        {campaigns.map((group) => (
          <li key={group.key} className="card p-4">
            <p className="kicker">{group.kind === "link" ? "The same link" : "The same words"} · {group.people} accounts{group.newAccounts ? `, ${group.newAccounts} new this week` : ""}</p>
            <p className="mt-1">{group.sample}</p>
            <p className="mt-1 flex flex-wrap gap-x-3 text-sm">
              {group.posts.map((post) => <Link key={post.id} href={`/post/${post.id}`} className="link">@{post.username ?? "someone"}</Link>)}
            </p>
          </li>
        ))}
      </ul>

      <h2 id="confirming" className="headline mt-8 scroll-mt-20 text-2xl">Accounts confirming together</h2>
      <p className="mt-2 text-ink-soft">{confirming.length ? `${confirming.length} found in the last ${LOOK_DAYS} days.` : `None found in the last ${LOOK_DAYS} days.`} Accounts that each said &ldquo;I saw this too&rdquo; on {SHARED_POSTS} or more of the same reports, within {WINDOW_MINUTES} minutes of each other. Friends at the same events do this too: this is only where to look, and nothing happens by itself.</p>
      <ul className="mt-3 space-y-3" data-confirming>
        {confirming.map((group) => (
          <li key={group.members.map((person) => person.id).join(" ")} className="card p-4">
            <p className="kicker">{group.members.length} accounts · {group.posts.length} reports · last {fullDate(group.lastAt)}</p>
            <p className="mt-1 flex flex-wrap gap-x-3 text-sm">
              {group.members.map((person) => <Link key={person.id} href={`/u/${person.username ?? ""}`} className="link">@{person.username ?? "someone"} <span className="text-ink-soft">(joined {fullDate(person.createdAt)})</span></Link>)}
            </p>
            <p className="mt-1 flex flex-wrap gap-x-3 text-sm">
              {group.posts.slice(0, 12).map((id, index) => <Link key={id} href={`/post/${id}`} className="link">report {index + 1}</Link>)}
            </p>
          </li>
        ))}
      </ul>

      {/* (a lookalike is only a lookalike: nothing shows on a post until someone here confirms it, lib/media/near-copies.ts) */}
      <h2 id="copies" className="headline mt-8 scroll-mt-20 text-2xl">Possible copies of footage</h2>
      <p className="mt-2 text-ink-soft">{nearCopies.length ? `${nearCopies.length} to look at, oldest first.` : "None to look at."} Footage that looks like what someone else posted first, perhaps cut or re-encoded. Two people filming the same thing can look alike, so look at both. Only if you say it is the same does the later post credit the first.</p>
      <ul className="mt-3 space-y-3" data-near-copies>
        {nearCopies.map((pair) => (
          <li key={pair.id} className="card p-4" data-near-copy={pair.id}>
            <p className="kicker">{pair.frames === 1 ? "The picture looks the same" : `${pair.matched} of ${pair.frames} seconds look the same`}</p>
            <div className="mt-2 grid grid-cols-2 gap-3 text-sm">
              <CopySide label="Posted first" file={pair.original} />
              <CopySide label="Posted later" file={pair.copy} />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <form action={decideNearCopyAction}>
                <input type="hidden" name="id" value={pair.id} />
                <input type="hidden" name="same" value="yes" />
                <button type="submit" className="button button-small">The same footage</button>
              </form>
              <form action={decideNearCopyAction}>
                <input type="hidden" name="id" value={pair.id} />
                <input type="hidden" name="same" value="no" />
                <button type="submit" className="button button-small">Not the same</button>
              </form>
            </div>
          </li>
        ))}
      </ul>
      {creditedCopies.length ? (
        <>
          <h3 className="mt-6 font-semibold">Credited lately</h3>
          <ul className="mt-2 divide-y divide-rule" data-credited-copies>
            {creditedCopies.map((pair) => (
              <li key={pair.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <Link href={`/post/${pair.copy.post?.id}`} className="link">{excerpt(pair.copy.post?.headline || pair.copy.post?.body || "A post", 70)}</Link>
                <form action={decideNearCopyAction}>
                  <input type="hidden" name="id" value={pair.id} />
                  <input type="hidden" name="same" value="no" />
                  <button type="submit" className="button button-small">Not the same after all</button>
                </form>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <h2 id="complaints" className="headline mt-8 scroll-mt-20 text-2xl">Complaints</h2>
      <p className="mt-2 text-ink-soft">
        {complaints.length ? `${complaints.length} open, oldest first.` : "No open complaints."} From people a post is about. Their name and email address are for you only: answer them by email if you need to know more. What you decide is shown to them at their complaint&apos;s address.
      </p>
      <ol className="mt-6 space-y-4">
        {complaints.map((complaint) => (
          <li key={complaint.id} className="card p-4" data-complaint-id={complaint.id}>
            <p className="kicker">{complaint.kind === "COUNTER_NOTICE" ? COUNTER_NOTICE_WORDS : COMPLAINT_KINDS.find((one) => one.kind === complaint.kind)?.words ?? complaint.kind}</p>
            {complaint.dueAt ? (
              <p className={`dateline mt-1 text-xs ${complaint.kind === "INTIMATE_IMAGE" ? "font-bold text-danger" : "text-ink-soft"}`} data-due>
                {complaint.kind === "COUNTER_NOTICE"
                  ? complaint.dueAt > now ? `May go back up from ${fullDate(complaint.dueAt)}, unless the notice's sender has gone to court` : "May go back up now, unless the notice's sender has gone to court"
                  : complaint.dueAt > now ? `Due within ${Math.max(1, Math.ceil((complaint.dueAt.getTime() - now.getTime()) / 3_600_000))} h (${fullDate(complaint.dueAt)})` : `Overdue since ${fullDate(complaint.dueAt)}`}
              </p>
            ) : null}
            <p className="mt-2">
              <Link href={`/post/${complaint.post.id}`} className="link">{complaint.post.headline || excerpt(complaint.post.body, 140)}</Link>
              <span className="block text-sm text-ink-soft">{complaint.post.anonymous ? `Posted anonymously by @${complaint.post.author.username ?? "someone"} (moderators only)` : `By @${complaint.post.author.username ?? "someone"}`}</span>
            </p>
            <p className="mt-2 whitespace-pre-wrap">&ldquo;{complaint.details}&rdquo;</p>
            {complaint.statements ? (() => {
              const said = complaint.statements as Statements;
              return (
                <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-2xl bg-surface p-3 text-sm">
                  {said.work ? <><dt className="text-ink-soft">The work</dt><dd className="whitespace-pre-wrap">{said.work}</dd></> : null}
                  <dt className="text-ink-soft">Address or phone</dt><dd>{said.address}</dd>
                  <dt className="text-ink-soft">Statements</dt><dd>{said.consent ? "Good faith, accuracy under penalty of perjury, and the court and service accepted." : "Good faith, and accuracy and authority under penalty of perjury."}</dd>
                  <dt className="text-ink-soft">Signed</dt><dd>{said.signature}</dd>
                </dl>
              );
            })() : null}
            {strikes.has(complaint.post.authorId) ? (
              <p className="mt-1 text-sm text-ink-soft">This reporter&apos;s posts taken down on copyright notices in the last year: {strikes.get(complaint.post.authorId)}. The Terms let an account that does this again and again be closed (the admin portal closes accounts).</p>
            ) : null}
            {complaint.replyText ? (
              <div className="mt-2 rounded-2xl bg-surface p-3">
                <p className="text-xs text-ink-soft">The reply they want shown with the post</p>
                <p className="mt-1 whitespace-pre-wrap">{complaint.replyText}</p>
              </div>
            ) : null}
            <p className="mt-1 text-sm text-ink-soft">{complaint.name} · <a href={`mailto:${complaint.contact}`} className="link">{complaint.contact}</a> · {fullDate(complaint.createdAt)}</p>
            <ActionForm action={decideComplaintAction} submitLabel="Record the decision" className="mt-3" submitClassName="button button-small button-primary">
              <input type="hidden" name="complaintId" value={complaint.id} />
              <fieldset>
                <legend className="label">Decision</legend>
                <label className="mr-4 inline-flex items-center gap-2">
                  <input type="radio" name="outcome" value="declined" defaultChecked /> Not upheld
                </label>
                <label className="inline-flex items-center gap-2">
                  <input type="radio" name="outcome" value="done" /> Upheld
                </label>
              </fieldset>
              <fieldset className="mt-2">
                <legend className="label">If upheld</legend>
                {complaint.post.sensitive ? null : (
                  <label className="flex items-center gap-2 py-1 text-sm">
                    <input type="checkbox" name="cover" /> Cover its pictures and videos as upsetting
                  </label>
                )}
                <label className="flex items-center gap-2 py-1 text-sm">
                  <input type="checkbox" name="askBlur" /> Ask its reporter to blur someone (they are told)
                </label>
                {complaint.kind === "RIGHT_OF_REPLY" ? (
                  <label className="flex items-center gap-2 py-1 text-sm">
                    <input type="checkbox" name="publishReply" /> Show their reply with the post
                  </label>
                ) : null}
                <p className="hint mt-1">
                  {complaint.kind === "INTIMATE_IMAGE" || complaint.kind === "COPYRIGHT"
                    ? "Upheld takes the post down for this reason, and your words are its public reason: say why without repeating what it shows."
                    : complaint.kind === "COUNTER_NOTICE"
                      ? "Upheld puts the post back up (from the date above): first tell the notice's sender, by email, what the counter-notice says."
                      : "To take the post down under one of the rules, report it (or decide its open report) as any other."}
                </p>
              </fieldset>
              <label htmlFor={`decision-${complaint.id}`} className="label mt-3">What was done (they read it)</label>
              <textarea id={`decision-${complaint.id}`} name="decision" required minLength={5} maxLength={1000} rows={2} className="field" />
            </ActionForm>
          </li>
        ))}
      </ol>

      {viewer.role === "ADMIN" ? (
        <>
          <h2 id="site-errors" className="headline mt-8 scroll-mt-20 text-2xl">The site&apos;s errors</h2>
          <p className="mt-2 text-ink-soft">{errors.length ? "Each kind of error the live site had while answering someone, the latest first. You are told of a new kind in the app." : "None so far."}</p>
          <ol className="mt-4 divide-y divide-rule">
            {errors.map((error) => (
              <li key={error.id} className="py-3" data-site-error={error.id}>
                <p className="font-semibold">{error.message}</p>
                <p className="dateline mt-1 text-xs text-ink-soft">{error.method} {error.path} · {error.kind} · {error.count} time{error.count === 1 ? "" : "s"} · last {fullDate(error.lastAt)}</p>
              </li>
            ))}
          </ol>
        </>
      ) : null}

      {/* child safety: each post taken down for it waits here until it has been reported to NCMEC (lib/safety/child-safety.ts) */}
      <h2 id="child-safety" className="headline mt-8 scroll-mt-20 text-2xl">Child safety reports</h2>
      <p className="mt-2 text-ink-soft">
        {toReport.length ? `${toReport.length} to report, oldest first.` : "None waiting."} A post taken down for the sexual abuse or exploitation of a child must be reported to NCMEC&apos;s CyberTipline. Make the report at{" "}
        <a href={CYBERTIPLINE} className="link" rel="noopener noreferrer" target="_blank">report.cybertip.org</a>, then write its number here. Its files are kept, served to nobody and never deleted, for a year. Do not download or copy them anywhere.
      </p>
      <ol className="mt-4 space-y-3">
        {toReport.map((report) => (
          <li key={report.id} className="card p-4" data-child-safety={report.id}>
            <p className="text-sm">Post {report.postId ?? "(deleted)"} · taken down {fullDate(report.createdAt)} · {report.storageKeys.length} file{report.storageKeys.length === 1 ? "" : "s"} kept until {fullDate(report.keepUntil)}</p>
            <ActionForm action={childSafetyReportAction} submitLabel="Record the report number" className="mt-2 flex flex-wrap items-end gap-2" submitClassName="button button-small button-primary">
              <input type="hidden" name="reportId" value={report.id} />
              <label className="flex flex-col text-sm">
                <span className="label">CyberTipline report number</span>
                <input name="number" required maxLength={40} className="field w-48" />
              </label>
            </ActionForm>
          </li>
        ))}
      </ol>
    </div>
  );
}
