// Accounts that confirm reports together (the owner, 12 November 2026: "anti-gaming protection ... detection of groups
// confirming together. Without this, the score can be faked on day one"). Two accounts are together when both said "I saw
// this too" on at least SHARED_POSTS of the same reports, each time within WINDOW_MINUTES of each other, in the last
// LOOK_DAYS; a group is accounts joined that way. Moderators see the groups (app/moderation/page.tsx) and decide what
// they are: friends who were at the same events, or accounts run to make reports look supported.
//
// Nothing is done to anyone here, and no score changes: discounting a group's confirmations would change how well
// supported a report looks, which is shown to the owner first (docs/plans/anti-gaming.md).
import { db } from "@/lib/db";

export const SHARED_POSTS = 3;
export const WINDOW_MINUTES = 10;
export const LOOK_DAYS = 30;
/** The most confirmations read at once (the newest). */
const READ_MAX = 20_000;

export type ConfirmingGroup = {
  /** Its accounts, the newest first. */
  members: { id: string; username: string | null; createdAt: Date }[];
  /** The reports at least two of them confirmed together. */
  posts: string[];
  /** When they last did. */
  lastAt: Date;
};

type Confirmation = { userId: string; postId: string; createdAt: Date };

/** The pairs of accounts that confirmed the same report within the window, with the reports they did it on. Pure. */
export function pairsTogether(confirmations: readonly Confirmation[], windowMs = WINDOW_MINUTES * 60_000): Map<string, Set<string>> {
  const byPost = new Map<string, Confirmation[]>();
  for (const one of confirmations) byPost.set(one.postId, [...(byPost.get(one.postId) ?? []), one]);
  const pairs = new Map<string, Set<string>>();
  for (const [postId, said] of byPost) {
    const inOrder = [...said].sort((one, other) => one.createdAt.getTime() - other.createdAt.getTime());
    for (let at = 0; at < inOrder.length; at += 1) {
      for (let next = at + 1; next < inOrder.length && inOrder[next].createdAt.getTime() - inOrder[at].createdAt.getTime() <= windowMs; next += 1) {
        if (inOrder[next].userId === inOrder[at].userId) continue;
        const key = [inOrder[at].userId, inOrder[next].userId].sort().join(" ");
        pairs.set(key, (pairs.get(key) ?? new Set<string>()).add(postId));
      }
    }
  }
  return pairs;
}

/** The groups: accounts joined by pairs that confirmed SHARED_POSTS or more reports together. Pure. */
export function groupsOf(pairs: ReadonlyMap<string, ReadonlySet<string>>, shared = SHARED_POSTS): { members: string[]; posts: string[] }[] {
  const parent = new Map<string, string>();
  const root = (id: string): string => {
    let at = id;
    while (parent.get(at) !== at) at = parent.get(at)!;
    parent.set(id, at);
    return at;
  };
  const strong = [...pairs].filter(([, posts]) => posts.size >= shared);
  for (const [key] of strong) {
    const [one, other] = key.split(" ");
    for (const id of [one, other]) if (!parent.has(id)) parent.set(id, id);
    parent.set(root(one), root(other));
  }
  const groups = new Map<string, { members: Set<string>; posts: Set<string> }>();
  for (const [key, posts] of strong) {
    const [one, other] = key.split(" ");
    const group = groups.get(root(one)) ?? { members: new Set<string>(), posts: new Set<string>() };
    group.members.add(one).add(other);
    for (const post of posts) group.posts.add(post);
    groups.set(root(one), group);
  }
  return [...groups.values()].map((group) => ({ members: [...group.members], posts: [...group.posts] })).sort((one, other) => other.members.length - one.members.length || other.posts.length - one.posts.length);
}

/** The groups confirming together lately, the largest first, for moderators. */
export async function confirmingTogether(now = new Date(), take = 20): Promise<ConfirmingGroup[]> {
  const since = new Date(now.getTime() - LOOK_DAYS * 86_400_000);
  const confirmations = await db.vote.findMany({ where: { kind: "CORROBORATE", createdAt: { gte: since }, postId: { not: null } }, orderBy: { createdAt: "desc" }, take: READ_MAX, select: { userId: true, postId: true, createdAt: true } });
  const groups = groupsOf(pairsTogether(confirmations.map((one) => ({ userId: one.userId, postId: one.postId!, createdAt: one.createdAt })))).slice(0, take);
  if (groups.length === 0) return [];
  const people = new Map((await db.user.findMany({ where: { id: { in: groups.flatMap((group) => group.members) } }, select: { id: true, username: true, createdAt: true } })).map((person) => [person.id, person]));
  const latest = new Map<string, Date>();
  for (const one of confirmations) {
    const key = `${one.userId} ${one.postId}`;
    if (!latest.has(key)) latest.set(key, one.createdAt);
  }
  return groups.map((group) => ({
    members: group.members.flatMap((id) => people.get(id) ?? []).sort((one, other) => other.createdAt.getTime() - one.createdAt.getTime()),
    posts: group.posts,
    lastAt: new Date(Math.max(...group.members.flatMap((id) => group.posts.map((post) => latest.get(`${id} ${post}`)?.getTime() ?? 0)))),
  }));
}
