// The transparency report (the owner's spec, 29 October 2026: "Transparency reports on moderation decisions and
// takedown requests"): what was decided, counted from the records as they stand, for the last 30 days and for all time.
// Numbers only: never who. Reports are counted as moderators decided them; complaints are what people a post is about
// asked for (lib/safety/complaints.ts). Nothing here is kept apart from the decisions themselves.
import { db } from "@/lib/db";
import { REMOVAL_REASONS, type RemovalReason } from "@/lib/moderation/removal-reasons";
import { requestCounts, requestsPublished } from "@/lib/site/authority-requests";

export type Period = {
  removals: Record<RemovalReason, number>;
  flags: { upheld: number; notUpheld: number; open: number };
  contextAdded: number;
  appeals: { upheld: number; notUpheld: number };
  complaints: { done: number; declined: number; open: number; repliesPublished: number };
};

async function period(since: Date | null): Promise<Period> {
  const after = since ? { gte: since } : undefined;
  const [removals, flags, contextAdded, appeals, complaints, replies] = await Promise.all([
    db.post.groupBy({ by: ["removalReason"], where: { removedAt: after ?? { not: null }, removalReason: { in: [...REMOVAL_REASONS] } }, _count: { _all: true } }),
    db.flag.groupBy({ by: ["status"], where: since ? { createdAt: after } : {}, _count: { _all: true } }),
    db.post.count({ where: { contextAt: after ?? { not: null } } }),
    db.appeal.groupBy({ by: ["status"], where: since ? { createdAt: after } : {}, _count: { _all: true } }),
    db.complaint.groupBy({ by: ["status"], where: since ? { createdAt: after } : {}, _count: { _all: true } }),
    db.complaint.count({ where: { kind: "RIGHT_OF_REPLY", status: "DONE", replyText: { not: null }, ...(since ? { createdAt: after } : {}) } }),
  ]);
  const of = <T extends { _count: { _all: number } }>(rows: T[], match: (row: T) => boolean) => rows.find(match)?._count._all ?? 0;
  return {
    removals: Object.fromEntries(REMOVAL_REASONS.map((reason) => [reason, of(removals, (row) => row.removalReason === reason)])) as Record<RemovalReason, number>,
    flags: { upheld: of(flags, (row) => row.status === "UPHELD"), notUpheld: of(flags, (row) => row.status === "REJECTED"), open: of(flags, (row) => row.status === "OPEN") },
    contextAdded,
    appeals: { upheld: of(appeals, (row) => row.status === "UPHELD"), notUpheld: of(appeals, (row) => row.status !== "UPHELD" && row.status !== "OPEN") },
    complaints: { done: of(complaints, (row) => row.status === "DONE"), declined: of(complaints, (row) => row.status === "DECLINED"), open: of(complaints, (row) => row.status === "OPEN"), repliesPublished: replies },
  };
}

export async function transparencyReport(now = new Date()) {
  const [month, ever] = await Promise.all([period(new Date(now.getTime() - 30 * 86_400_000)), period(null)]);
  // (requests from authorities: only once they are cleared to be said in public, lib/site/authority-requests.ts)
  return { month, ever, requests: requestsPublished() ? await requestCounts(null) : null };
}
