// One news outlet's team (lib/accounts/teams.ts), as the person looking may see it. The desk, the tips sent to it
// (lib/accounts/tips.ts), the log and the outlet's posts are for its editors and its own account; the team itself is changed from its own account alone. Nobody off the
// team learns that this page exists.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { deleteTipAction, inviteToTeamAction, publishSubmissionAction, removeFromTeamAction, sendBackSubmissionAction, setTeamRoleAction, withdrawSubmissionAction } from "@/app/team-actions";
import { ActionForm } from "@/components/shell/action-form";
import { requireViewer } from "@/lib/accounts/session";
import { TEAM_NOTE_MAX, teamPage } from "@/lib/accounts/teams";
import { TIP_DAYS, markTipsRead, tipsFor } from "@/lib/accounts/tips";
import { db } from "@/lib/db";
import { excerpt, fullDate } from "@/lib/site/format";

export const metadata: Metadata = { title: "Team" };
export const dynamic = "force-dynamic";

const name = (one: { displayName: string | null; username: string | null } | null) => (one ? one.displayName || `@${one.username}` : "Someone no longer on WePeop");
/** What a report at the desk says, from what the editor sent. */
const summary = (payload: unknown) => {
  const post = (payload ?? {}) as { headline?: unknown; body?: unknown };
  return excerpt(String(post.headline || post.body || "A report"), 160);
};
const STATUS = { WAITING: "Waiting for an editor", PUBLISHED: "Published", SENT_BACK: "Sent back" } as const;

export default async function TeamPage({ params }: PageProps<"/you/team/[outlet]">) {
  const { outlet: username } = await params;
  const viewer = await requireViewer(`/you/team/${username}`);
  const outlet = await db.user.findFirst({ where: { username: username.toLowerCase() }, select: { id: true, username: true, displayName: true, reporterType: true } });
  const team = outlet ? await teamPage(outlet.id, viewer.id) : null;
  if (!outlet || !team) notFound();
  const { canRun, role, editing, members, desk, mine, log, recent } = team;
  // (read once they are shown here: the next visit says which are new)
  const tips = editing ? await tipsFor(outlet.id) : [];
  if (tips.some((tip) => !tip.readAt)) await markTipsRead(outlet.id);

  return (
    <div className="mx-auto max-w-2xl">
      <p className="text-sm"><Link href="/you/team" className="link">Team</Link></p>
      <h1 className="headline break-words text-3xl">{name(outlet)}</h1>
      <p className="mt-2 text-ink-soft">{canRun ? "Your outlet's team. Nobody on it has this account's sign-in." : role === "EDITOR" ? "You are an editor: choose this outlet under “Post as” to publish in its name." : "You are a reporter: choose this outlet under “Post as”, and your report comes to its editors."}</p>
      {canRun && outlet.reporterType !== "OUTLET" ? <p className="mt-2 text-sm">To have a team, say this account is a news outlet in <Link href="/settings#settings-profile" className="link">Settings</Link>.</p> : null}

      {editing ? (
        <section className="mt-8" aria-labelledby="desk-title" data-team-desk>
          <h2 id="desk-title" className="headline text-2xl">The desk</h2>
          <p className="mt-1 text-ink-soft">{desk.length ? `${desk.length} waiting, oldest first.` : "Nothing waiting."}</p>
          <ul className="mt-3 space-y-4">
            {desk.map((report) => (
              <li key={report.id} className="card p-4">
                <p className="kicker">From {name(report.reporter)}, {fullDate(report.createdAt)}</p>
                <p className="mt-1">{summary(report.payload)}</p>
                {report.mediaIds.length ? (
                  <div className="mt-2 flex gap-2">
                    {report.mediaIds.slice(0, 4).map((id) => (
                      // eslint-disable-next-line @next/next/no-img-element -- the small picture the site makes of an upload
                      <img key={id} src={`/media/${id}/small`} alt="" loading="lazy" className="h-20 w-20 rounded bg-rule object-cover" />
                    ))}
                  </div>
                ) : null}
                <ActionForm action={publishSubmissionAction} submitLabel="Publish in the outlet's name" submitClassName="button button-small button-primary" className="mt-3">
                  <input type="hidden" name="id" value={report.id} />
                </ActionForm>
                <ActionForm action={sendBackSubmissionAction} submitLabel="Send back" submitClassName="button button-small" className="mt-2 space-y-2">
                  <input type="hidden" name="id" value={report.id} />
                  <input name="note" required maxLength={TEAM_NOTE_MAX} aria-label="What it needs" placeholder="What it needs" className="field" />
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {editing ? (
        <section id="tips" className="mt-8 scroll-mt-20" aria-labelledby="tips-title" data-team-tips>
          <h2 id="tips-title" className="headline text-2xl">Tips</h2>
          <p className="mt-1 text-ink-soft">
            Sent to the outlet from its profile. None says who sent it: WePeop does not keep that. Each is deleted {TIP_DAYS} days after it came.
          </p>
          {tips.length ? (
            <ul className="mt-3 space-y-3">
              {tips.map((tip) => (
                <li key={tip.id} className="card p-4">
                  <p className="text-sm text-ink-soft">{tip.readAt ? "" : "New · "}{fullDate(tip.createdAt)}</p>
                  <p className="mt-2 whitespace-pre-line break-words">{tip.body}</p>
                  <p className="mt-2 text-sm">{tip.contact ? <>To reach them: <span className="break-all font-semibold">{tip.contact}</span></> : "They left no way to reach them."}</p>
                  <form action={deleteTipAction} className="mt-2" data-acts>
                    <input type="hidden" name="outletId" value={outlet.id} />
                    <input type="hidden" name="tipId" value={tip.id} />
                    <button type="submit" className="button button-small">Delete</button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-ink-soft">No tips yet. Tips sent from your outlet&apos;s profile arrive here.</p>
          )}
        </section>
      ) : null}

      {mine.length ? (
        <section className="mt-8" aria-labelledby="mine-title">
          <h2 id="mine-title" className="headline text-2xl">Your reports</h2>
          <ul className="mt-3 divide-y divide-rule">
            {mine.map((report) => (
              <li key={report.id} className="py-2 text-sm">
                <p>{report.postId ? <Link href={`/post/${report.postId}`} className="link">{summary(report.payload)}</Link> : summary(report.payload)}</p>
                <p className="text-ink-soft">{STATUS[report.status]}, {fullDate(report.createdAt)}</p>
                {report.note ? <p className="mt-1">The editor said: {report.note}</p> : null}
                {report.status === "WAITING" ? (
                  <form action={withdrawSubmissionAction} className="mt-1">
                    <input type="hidden" name="id" value={report.id} />
                    <button type="submit" className="button button-small">Take it back</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-8" aria-labelledby="members-title" data-team-members>
        <h2 id="members-title" className="headline text-2xl">The team</h2>
        {members.length ? (
          <ul className="mt-3 divide-y divide-rule">
            {members.map((member) => (
              <li key={member.user.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 break-words"><Link href={`/u/${member.user.username}`} className="font-semibold hover:underline">{name(member.user)}</Link> {member.acceptedAt ? (member.role === "EDITOR" ? "Editor" : "Reporter") : "Asked, waiting for them"}</span>
                {canRun ? (
                  <span className="flex gap-2">
                    {member.acceptedAt ? (
                      <form action={setTeamRoleAction}>
                        <input type="hidden" name="userId" value={member.user.id} />
                        <input type="hidden" name="role" value={member.role === "EDITOR" ? "REPORTER" : "EDITOR"} />
                        <button type="submit" className="button button-small">Make {member.role === "EDITOR" ? "a reporter" : "an editor"}</button>
                      </form>
                    ) : null}
                    <form action={removeFromTeamAction}>
                      <input type="hidden" name="userId" value={member.user.id} />
                      <button type="submit" className="button button-small">{member.acceptedAt ? "Take off the team" : "Take back"}</button>
                    </form>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-ink-soft">Nobody yet.</p>}
        {canRun ? (
          <ActionForm action={inviteToTeamAction} submitLabel="Ask them to join" className="mt-4 space-y-2">
            <label htmlFor="team-username" className="label">Their username</label>
            <input id="team-username" name="username" required className="field" placeholder="@username" autoComplete="off" autoCapitalize="none" />
            <label className="flex items-center justify-between gap-2 text-sm">
              <span>As</span>
              <select name="role" defaultValue="REPORTER" className="field w-auto py-1">
                <option value="REPORTER">A reporter: their reports go to the editors</option>
                <option value="EDITOR">An editor: they publish in the outlet&apos;s name</option>
              </select>
            </label>
          </ActionForm>
        ) : (
          <form action={removeFromTeamAction} className="mt-4">
            <input type="hidden" name="outletId" value={outlet.id} />
            <button type="submit" className="button button-small">Leave this team</button>
          </form>
        )}
      </section>

      {editing ? (
        <>
          <section className="mt-8" aria-labelledby="recent-title">
            <h2 id="recent-title" className="headline text-2xl">Its latest posts</h2>
            <ul className="mt-3 divide-y divide-rule">
              {recent.map((post) => (
                <li key={post.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <Link href={`/post/${post.id}`} className="link">{excerpt(post.headline || post.body, 90)}</Link>
                  <Link href={`/post/${post.id}/edit`} className="button button-small">Edit</Link>
                </li>
              ))}
            </ul>
          </section>
          <section className="mt-8" aria-labelledby="log-title" data-team-log>
            <h2 id="log-title" className="headline text-2xl">Who did what</h2>
            <p className="mt-1 text-ink-soft">For the team alone: readers see only the outlet.</p>
            <ul className="mt-3 divide-y divide-rule">
              {log.map((entry) => (
                <li key={entry.id} className="py-2 text-sm">
                  {name(entry.user)} {entry.action === "PUBLISHED" ? "published" : "edited"} <Link href={`/post/${entry.post.id}`} className="link">{excerpt(entry.post.headline || entry.post.body, 70)}</Link>, {fullDate(entry.createdAt)}
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : null}
    </div>
  );
}
