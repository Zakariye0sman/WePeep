// A reporter's dashboard (the owner's spec, 29 October 2026: "Creator analytics. Add accuracy rate, corrections made, and
// how often others corroborated their reports"; "Dashboard button for analytics" on one's own profile): their record
// (lib/accounts/record.ts), and each of their recent reports with its label, how many said they saw it, and how often it
// was opened. Theirs alone. Each report's own Insights has more.
import type { Metadata } from "next";
import Link from "next/link";

import { StatusLabel } from "@/components/posts/status-label";
import { requireViewer } from "@/lib/accounts/session";
import { reporterRecord } from "@/lib/accounts/record";
import { db } from "@/lib/db";
import { excerpt, plural, timeAgo } from "@/lib/site/format";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

const MONTH = 30 * 86_400_000;

export default async function DashboardPage() {
  const viewer = await requireViewer("/you/dashboard");
  const now = new Date();
  const [record, recent, month] = await Promise.all([
    reporterRecord(viewer.id),
    db.post.findMany({
      where: { authorId: viewer.id, parentId: null, removedAt: null },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: { id: true, headline: true, body: true, createdAt: true, status: true, stance: true, views: true, seen: true, _count: { select: { votes: { where: { kind: "CORROBORATE" } }, thread: { where: { removedAt: null } } } } },
    }),
    db.post.aggregate({ where: { authorId: viewer.id, parentId: null, removedAt: null, createdAt: { gt: new Date(now.getTime() - MONTH) } }, _count: { _all: true }, _sum: { views: true } }),
  ]);
  const tiles: [string, string, string][] = [
    ["Accuracy", record.accuracy === null ? "Not checked yet" : `${record.accuracy}%`, record.checked ? `${record.verified} of ${record.checked} checked reports verified` : "No report of yours has been checked yet"],
    ["Corroborations", String(record.corroborations), "Times people who were there said they saw what you reported"],
    ["Corrections", String(record.corrections), "Corrections you marked on your reports"],
    ["Reports", String(record.reports), `${plural(month._count._all, "report")} in the last 30 days, opened ${month._sum.views ?? 0} times`],
  ];
  return (
    <div className="max-w-3xl">
      <h1 className="headline text-3xl">Dashboard</h1>
      <p className="hint mt-1">How your reports are doing. Only you see this. Likes are left out on purpose: they never decide what is true.</p>
      <dl className="mt-5 grid gap-3 sm:grid-cols-2">
        {tiles.map(([name, value, detail]) => (
          <div key={name} className="card p-4">
            <dt className="text-sm text-ink-soft">{name}</dt>
            <dd className="mt-1 text-2xl font-semibold">{value}</dd>
            <dd className="mt-1 text-sm text-ink-soft">{detail}</dd>
          </div>
        ))}
      </dl>
      {record.badges.length ? <p className="mt-4 text-sm">Badges: {record.badges.map((badge) => badge.words).join(", ")}.</p> : null}

      <section aria-labelledby="recent-title" className="mt-8">
        <h2 id="recent-title" className="headline text-2xl">Your latest reports</h2>
        {recent.length ? (
          <ol className="mt-3 divide-y divide-rule border-y border-rule">
            {recent.map((post) => (
              <li key={post.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <StatusLabel status={post.status} stance={post.stance} />
                    <Link href={`/post/${post.id}`} className="min-w-0 truncate font-semibold hover:underline">{post.headline || excerpt(post.body, 70)}</Link>
                  </p>
                  <p className="mt-1 text-sm text-ink-soft">
                    {timeAgo(post.createdAt, now)} · {plural(post._count.votes, "witness", "witnesses")} · opened {plural(post.views, "time")} · {plural(post._count.thread, "reply", "replies")}
                  </p>
                </div>
                <Link href={`/post/${post.id}/insights`} className="button button-small shrink-0">Insights</Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-ink-soft">You have not reported anything yet.</p>
        )}
      </section>
    </div>
  );
}
