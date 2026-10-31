// Team: the news outlets someone works for, and those asking them to (lib/accounts/teams.ts). An outlet's own account goes
// straight to its team, unless it is asked onto another.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { answerTeamInviteAction } from "@/app/team-actions";
import { requireViewer } from "@/lib/accounts/session";
import { teamsOf } from "@/lib/accounts/teams";

export const metadata: Metadata = { title: "Team" };
export const dynamic = "force-dynamic";

export default async function TeamsPage() {
  const viewer = await requireViewer("/you/team");
  const { asking, joined, outlet } = await teamsOf(viewer.id);
  if (outlet && !asking.length && !joined.length) redirect(`/you/team/${viewer.username}`);
  const name = (one: { displayName: string | null; username: string | null }) => one.displayName || `@${one.username}`;
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="headline text-3xl">Team</h1>
      <p className="mt-2 text-ink-soft">The news outlets you work for. You write from your own account, and readers see only the outlet.</p>

      {asking.length ? (
        <section className="mt-6" aria-labelledby="asking-title">
          <h2 id="asking-title" className="font-semibold">Asking you to join</h2>
          <ul className="mt-2 space-y-3">
            {asking.map((one) => (
              <li key={one.outlet.id} className="card p-4">
                <p><Link href={`/u/${one.outlet.username}`} className="font-semibold hover:underline">{name(one.outlet)}</Link> asks you to join as {one.role === "EDITOR" ? "an editor, who publishes in its name" : "a reporter, whose reports go to its editors"}.</p>
                <div className="mt-2 flex gap-2">
                  {(["yes", "no"] as const).map((answer) => (
                    <form key={answer} action={answerTeamInviteAction}>
                      <input type="hidden" name="outletId" value={one.outlet.id} />
                      <input type="hidden" name="answer" value={answer} />
                      <button type="submit" className={`button button-small ${answer === "yes" ? "button-primary" : ""}`}>{answer === "yes" ? "Join" : "No, thank you"}</button>
                    </form>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-6" aria-labelledby="joined-title">
        <h2 id="joined-title" className="font-semibold">Your teams</h2>
        {outlet ? <p className="mt-2"><Link href={`/you/team/${viewer.username}`} className="link">Your own outlet&apos;s team</Link></p> : null}
        {joined.length ? (
          <ul className="mt-2 divide-y divide-rule">
            {joined.map((one) => (
              <li key={one.outlet.id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/you/team/${one.outlet.username}`} className="min-w-0 break-words font-semibold hover:underline">{name(one.outlet)}</Link>
                <span className="text-sm text-ink-soft">{one.role === "EDITOR" ? "Editor" : "Reporter"}</span>
              </li>
            ))}
          </ul>
        ) : outlet ? null : <p className="mt-2 text-ink-soft">None yet. A news outlet asks you to join by your username. If your account is an outlet, say so in <Link href="/settings#settings-profile" className="link">Settings</Link>.</p>}
      </section>
    </div>
  );
}
