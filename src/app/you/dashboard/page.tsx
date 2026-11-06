// A reporter's Insights (the owner's spec, 29 October 2026: "Creator analytics. Add accuracy rate, corrections made, and
// how often others corroborated their reports"; "Dashboard button for analytics" on one's own profile): their record
// (lib/accounts/record.ts), and each of their recent reports with its label, how many said they saw it, and how often it
// was opened. Theirs alone. A report's own numbers (?post=<id>) are at the top: since 6 November 2026 one page, which was
// two (the owner: the Dashboard and each post's Insights; /post/<id>/insights comes here).
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PostInsights } from "@/components/posts/post-insights";
import { StatusLabel } from "@/components/posts/status-label";
import { requireViewer } from "@/lib/accounts/session";
import { reporterRecord } from "@/lib/accounts/record";
import { db } from "@/lib/db";
import { excerpt, plural, timeAgo } from "@/lib/site/format";

export const metadata: Metadata = { title: "Insights" };
export const dynamic = "force-dynamic";

const MONTH = 30 * 86_400_000;

export default async function DashboardPage({ searchParams }: PageProps<"/you/dashboard">) {
  const viewer = await requireViewer("/you/dashboard");
  const asked = (await searchParams).post;
  const postId = typeof asked === "string" ? asked : null;
  // (no counts of views for a teen's account to chase: lib/accounts/teens.ts)
  if (viewer.teen) redirect("/you");
  const now = new Date();
  const [record, recent, month, one] = await Promise.all([
    reporterRecord(viewer.id),
    db.post.findMany({
      where: { authorId: viewer.id, parentId: null, removedAt: null },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: { id: true, headline: true, body: true, createdAt: true, status: true, stance: true, views: true, seen: true, _count: { select: { votes: { where: { kind: "CORROBORATE" } }, thread: { where: { removedAt: null } } } } },
    }),
    db.post.aggregate({ where: { authorId: viewer.id, parentId: null, removedAt: null, createdAt: { gt: new Date(now.getTime() - MONTH) } }, _count: { _all: true }, _sum: { views: true } }),
    // (the post they opened Insights from: theirs alone)
    postId ? db.post.findFirst({ where: { id: postId, authorId: viewer.id }, select: { id: true, headline: true, body: true } }) : null,
  ]);
  const tiles: [string, string, string][] = [
    ["Accuracy", record.accuracy === null ? "–" : `${record.accuracy}%`, record.checked ? `${record.verified} of ${record.checked} checked reports verified` : "No report of yours has been checked yet"],
    ["Corroborations", String(record.corroborations), "Times people who were there said they saw what you reported"],
    ["Corrections", String(record.corrections), "Corrections you marked on your reports"],
    ["Reports", String(record.reports), `${plural(month._count._all, "report")} in the last 30 days, opened ${month._sum.views ?? 0} times`],
  ];
  return (
    <div className="max-w-3xl">
      {/* (in the app the bar at the top already says "Insights") */}
      <h1 className="headline text-3xl app:sr-only">Insights</h1>
      {one ? <PostInsights postId={one.id} viewerId={viewer.id} title={one} /> : null}
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-5 app:mt-0">
        {tiles.map(([name, value, detail]) => (
          <div key={name}>
            <dt className="text-sm text-ink-soft">{name}</dt>
            <dd className="text-3xl font-semibold tabular-nums">{value}</dd>
            <dd className="mt-0.5 text-sm text-ink-soft">{detail}</dd>
          </div>
        ))}
      </dl>
      {record.badges.length ? <p className="mt-4 text-sm">Badges: {record.badges.map((badge) => badge.words).join(", ")}.</p> : null}

      <section aria-labelledby="recent-title" className="mt-6 border-t border-rule pt-4">
        <h2 id="recent-title" className="font-semibold">Your latest reports</h2>
        {recent.length ? (
          <ol className="mt-1">
            {recent.map((post) => (
              <li key={post.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2">
                    <StatusLabel status={post.status} stance={post.stance} />
                    <Link href={`/post/${post.id}`} className="min-w-0 truncate font-medium hover:underline">{post.headline || excerpt(post.body, 70)}</Link>
                  </p>
                  <p className="mt-0.5 text-sm text-ink-soft">
                    {timeAgo(post.createdAt, now)} · {plural(post._count.votes, "witness", "witnesses")} · opened {plural(post.views, "time")} · {plural(post._count.thread, "reply", "replies")}
                  </p>
                </div>
                <Link href={`/you/dashboard?post=${post.id}#insights`} className="shrink-0 text-sm font-semibold text-brand-ink">Insights</Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-ink-soft">You have not reported anything yet.</p>
        )}
      </section>
    </div>
  );
}
