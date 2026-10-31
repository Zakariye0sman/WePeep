// A reporter's record, as their profile and their dashboard show it (the owner's spec, 29 October 2026: "Instead of
// only followers and likes, show: Reports, Followers, Accuracy rate, Corroborations"; a trust card with "Member since",
// "Number of corrections made", "Number of reports verified", "Any warnings or removed posts (visible for transparency)",
// "Topics they cover most"; and "Accuracy-based badges (for example, '50 verified reports') instead of streaks").
//
// Every number is counted from the database as it stands. The accuracy rate is of the reports that have been checked
// (labelled Verified, Disputed or False): a report nobody has checked yet counts neither way, so a new reporter is not
// marked down for being new. Nothing here is a rank, and nothing here moves a post anywhere.
import { db } from "@/lib/db";
import { REMOVAL_REASONS } from "@/lib/moderation/removal-reasons";
import type { ReporterType } from "@/generated/prisma/client";

export type { ReporterType };

export const REPORTER_TYPE_WORDS: Record<ReporterType, string> = {
  CITIZEN: "Citizen reporter",
  JOURNALIST: "Professional journalist",
  OUTLET: "News outlet",
};

export type Badge = { key: string; words: string; why: string };

export type ReporterRecord = {
  reports: number;
  /** Their reports that were checked, and those of them labelled Verified. Null rate: none checked yet. */
  checked: number;
  verified: number;
  disputed: number;
  falseReports: number;
  accuracy: number | null;
  /** "I saw this too" on their reports. */
  corroborations: number;
  corrections: number;
  /** Their posts a moderator took down (their own deletions are not counted). */
  removed: number;
  topics: string[];
  badges: Badge[];
};

/** The accuracy rate, as a whole percentage of the checked reports that were verified; null when none was checked. */
export function accuracyOf(verified: number, checked: number): number | null {
  return checked > 0 ? Math.round((100 * verified) / checked) : null;
}

/** Badges for what was done well, never for how often: verified reports, witnesses, corrections. */
export function badgesFor(record: Pick<ReporterRecord, "verified" | "corroborations" | "corrections"> & { helpfulComments?: number }): Badge[] {
  const badges: Badge[] = [];
  const verifiedAt = [100, 50, 10, 1].find((count) => record.verified >= count);
  if (verifiedAt) badges.push({ key: `verified-${verifiedAt}`, words: verifiedAt === 1 ? "First verified report" : `${verifiedAt} verified reports`, why: `${verifiedAt === 1 ? "A report" : `${verifiedAt} reports`} of theirs checked and confirmed.` });
  const witnessedAt = [100, 25].find((count) => record.corroborations >= count);
  if (witnessedAt) badges.push({ key: `witnessed-${witnessedAt}`, words: `Confirmed by ${witnessedAt} witnesses`, why: `People who were there said they saw what they reported, ${witnessedAt} times or more.` });
  if (record.corrections > 0) badges.push({ key: "corrects", words: "Corrects their reports", why: "They have marked a correction to a report of theirs, in plain view." });
  // (kindness beside accuracy: the spec's "Kindness and helpfulness badges")
  if ((record.helpfulComments ?? 0) >= 25) badges.push({ key: "helpful", words: "Helpful in the comments", why: "People found their comments helpful 25 times or more." });
  return badges;
}

export async function reporterRecord(userId: string): Promise<ReporterRecord> {
  // (never their anonymous posts: a record that moved with one would say whose it was; lib/posts/anonymous.ts)
  const live = { authorId: userId, parentId: null, removedAt: null, anonymous: false, asking: false };
  const [reports, labels, corroborations, corrections, removed, topics, helpfulComments] = await Promise.all([
    db.post.count({ where: live }),
    db.post.groupBy({ by: ["status"], where: { ...live, status: { not: "UNVERIFIED" } }, _count: { _all: true } }),
    db.vote.count({ where: { kind: "CORROBORATE", post: live } }),
    db.postRevision.count({ where: { correction: true, post: { authorId: userId, anonymous: false } } }),
    // (a moderator's: for one of the four rules, or, recorded before reasons were, by someone else; never a post they hid
    // themselves, or a comment held or removed by a reporter: lib/posts/hidden.ts)
    db.post.count({ where: { authorId: userId, anonymous: false, removedAt: { not: null }, OR: [{ removalReason: { in: [...REMOVAL_REASONS] } }, { removalReason: null, removedById: { not: userId } }] } }),
    db.post.groupBy({ by: ["topicId"], where: { ...live, topicId: { not: null } }, _count: { _all: true }, orderBy: { _count: { topicId: "desc" } }, take: 4 }),
    db.vote.count({ where: { kind: "HELPFUL_COMMENT", post: { authorId: userId, anonymous: false, removedAt: null } } }),
  ]);
  const count = (status: string) => labels.find((row) => row.status === status)?._count._all ?? 0;
  const verified = count("VERIFIED");
  const disputed = count("DISPUTED");
  const falseReports = count("FALSE");
  const checked = verified + disputed + falseReports;
  const named = topics.length ? await db.topic.findMany({ where: { id: { in: topics.map((row) => row.topicId!) } }, select: { id: true, name: true } }) : [];
  const record = {
    reports,
    checked,
    verified,
    disputed,
    falseReports,
    accuracy: accuracyOf(verified, checked),
    corroborations,
    corrections,
    removed,
    topics: topics.map((row) => named.find((topic) => topic.id === row.topicId)?.name).filter((name): name is string => Boolean(name)),
  };
  return { ...record, badges: badgesFor({ ...record, helpfulComments }) };
}

/** Their reports of some length or more ("Articles": longer written stories), the newest first (anonymous ones only for them). */
export async function articleIds(userId: string, minimum: number, take: number, skip = 0, mine = false): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Post"
    WHERE "authorId" = ${userId} AND "parentId" IS NULL AND "removedAt" IS NULL AND "clip" = false AND length("body") >= ${minimum} AND ("anonymous" = false OR ${mine})
    ORDER BY "createdAt" DESC LIMIT ${take} OFFSET ${skip}`;
  return rows.map((row) => row.id);
}

/** The events they reported on, the latest first (on an anonymous report's strength only for them). */
export function eventsReportedOn(userId: string, take = 30, mine = false) {
  return db.incident.findMany({
    where: { mergedIntoId: null, posts: { some: { authorId: userId, removedAt: null, ...(mine ? {} : { anonymous: false }) } } },
    orderBy: { updatedAt: "desc" },
    take,
    select: { id: true, title: true, updatedAt: true, serious: true, location: { select: { name: true } }, _count: { select: { posts: { where: { removedAt: null } } } } },
  });
}
