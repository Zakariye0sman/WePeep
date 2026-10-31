// The weekly impact recap (the owner's spec, 29 October 2026: "Weekly impact recap: 'Your report was viewed 12,000
// times, corroborated by 8 people and picked up by 2 outlets'"; "Encouragement notifications"). Once a week, to someone
// who reported in it (RECAP, which they can switch off in Settings): what their reports of the last week came to.
// Counted from the records as they stand; never a rank, and nothing moves by it.
import { db } from "@/lib/db";
import { notify } from "@/lib/notifications";

const WEEK = 7 * 86_400_000;
const AT_MOST = 500;

export type Recap = { reports: number; views: number; corroborations: number; thanks: number };

/** The recap in a line: only what there is. */
export function recapWords(recap: Recap): string {
  const parts = [
    recap.reports === 1 ? "1 report" : `${recap.reports} reports`,
    recap.views ? `seen ${recap.views.toLocaleString("en-GB")} ${recap.views === 1 ? "time" : "times"}` : null,
    recap.corroborations ? `corroborated by ${recap.corroborations === 1 ? "1 person" : `${recap.corroborations} people`}` : null,
    recap.thanks ? `thanked by ${recap.thanks === 1 ? "1 person" : `${recap.thanks} people`}` : null,
  ].filter((part): part is string => Boolean(part));
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
}

/** What someone's reports of the last week came to. */
export async function recapOf(userId: string, now = new Date()): Promise<Recap> {
  const posts = await db.post.findMany({ where: { authorId: userId, parentId: null, removedAt: null, createdAt: { gt: new Date(now.getTime() - WEEK) } }, select: { id: true, views: true } });
  const ids = posts.map((post) => post.id);
  const votes = ids.length ? await db.vote.groupBy({ by: ["kind"], where: { postId: { in: ids }, kind: { in: ["CORROBORATE", "THANK"] } }, _count: { _all: true } }) : [];
  const count = (kind: string) => votes.find((row) => row.kind === kind)?._count._all ?? 0;
  return { reports: posts.length, views: posts.reduce((sum, post) => sum + post.views, 0), corroborations: count("CORROBORATE"), thanks: count("THANK") };
}

/** Sends the recaps due. Run hourly (lib/site/housekeeping.ts). */
export async function sendRecaps(now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - WEEK);
  const people = await db.user.findMany({
    where: { OR: [{ recappedAt: null }, { recappedAt: { lt: before } }], posts: { some: { parentId: null, removedAt: null, createdAt: { gt: before } } } },
    take: AT_MOST,
    select: { id: true },
  });
  let told = 0;
  for (const { id } of people) {
    await db.user.update({ where: { id }, data: { recappedAt: now } });
    if (await notify({ userId: id, kind: "IMPACT_RECAP", detail: recapWords(await recapOf(id, now)) })) told += 1;
  }
  return told;
}
