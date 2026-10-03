// Setting up after joining: five short steps, the first required (a username, and agreeing to the Terms), the rest
// skippable. Someone who leaves part-way through picks up where the steps begin again next time they sign in; whoever
// finishes or skips the rest is not asked again (User.onboardedAt).
//
// Only what is really on the site is suggested: topics, places and reporters that have posts. Nothing is invented to
// fill an empty site.
import { db } from "@/lib/db";
import { notify } from "@/lib/notifications";

export const ONBOARDING_STEPS = [
  { key: "name", path: "/welcome", title: "Your name" },
  { key: "place", path: "/welcome/place", title: "Your place" },
  { key: "how", path: "/welcome/how", title: "How Prosophic works" },
  { key: "safety", path: "/welcome/safety", title: "Staying safe" },
  { key: "follow", path: "/welcome/follow", title: "Follow" },
] as const;

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number]["key"];

const withNext = (path: string, next: string) => (next && next !== "/" ? `${path}?next=${encodeURIComponent(next)}` : path);

/** Where a step is, carrying on to `next` (where the person was going) at the end. */
export function stepHref(step: OnboardingStep, next: string): string {
  return withNext(ONBOARDING_STEPS.find((item) => item.key === step)!.path, next);
}

/** The step after this one, or the closing page after the last. */
export function afterStep(step: OnboardingStep, next: string): string {
  const index = ONBOARDING_STEPS.findIndex((item) => item.key === step);
  const following = ONBOARDING_STEPS[index + 1];
  return withNext(following ? following.path : "/welcome/done", next);
}

/** Marks setting up as done (the first time only). */
export async function finishOnboarding(userId: string): Promise<void> {
  await db.user.updateMany({ where: { id: userId, onboardedAt: null }, data: { onboardedAt: new Date() } });
}

export type Suggestion = { id: string; name: string; detail: string; following: boolean };

const postsLabel = (count: number) => `${count} ${count === 1 ? "post" : "posts"}`;

/**
 * What there is to follow, most active first: topics and places that have posts, and people who have posted. Each says
 * whether the person already follows it. Empty lists on a site with nothing posted yet.
 */
export async function suggestionsToFollow(userId: string, limit = 8): Promise<{ topics: Suggestion[]; places: Suggestion[]; people: Suggestion[] }> {
  const live = { parentId: null, removedAt: null };
  const [topics, places, people, follows] = await Promise.all([
    db.topic.findMany({
      where: { posts: { some: live } },
      select: { id: true, name: true, _count: { select: { posts: { where: live } } } },
      orderBy: { posts: { _count: "desc" } },
      take: limit,
    }),
    db.location.findMany({
      where: { posts: { some: live } },
      select: { id: true, name: true, region: true, _count: { select: { posts: { where: live } } } },
      orderBy: { posts: { _count: "desc" } },
      take: limit,
    }),
    db.user.findMany({
      where: { id: { not: userId }, username: { not: null }, posts: { some: live } },
      select: { id: true, username: true, displayName: true, _count: { select: { posts: { where: live } } } },
      orderBy: { posts: { _count: "desc" } },
      take: limit,
    }),
    db.follow.findMany({ where: { followerId: userId }, select: { userId: true, locationId: true, topicId: true } }),
  ]);
  const followed = new Set(follows.flatMap((follow) => [follow.userId, follow.locationId, follow.topicId].filter(Boolean)));
  return {
    topics: topics.map((topic) => ({ id: topic.id, name: topic.name, detail: postsLabel(topic._count.posts), following: followed.has(topic.id) })),
    places: places.map((place) => ({ id: place.id, name: place.name, detail: [place.region, postsLabel(place._count.posts)].filter(Boolean).join(" · "), following: followed.has(place.id) })),
    people: people.map((person) => ({
      id: person.id,
      name: person.displayName ? `${person.displayName} (@${person.username})` : `@${person.username}`,
      detail: postsLabel(person._count.posts),
      following: followed.has(person.id),
    })),
  };
}

/** Follows what was ticked. What is already followed stays followed; anything that does not exist is passed over. */
export async function followChosen(userId: string, chosen: { topicIds: string[]; locationIds: string[]; userIds: string[] }): Promise<number> {
  const unique = (ids: string[]) => [...new Set(ids.filter(Boolean))].slice(0, 100);
  const [topics, places, people, existing] = await Promise.all([
    db.topic.findMany({ where: { id: { in: unique(chosen.topicIds) } }, select: { id: true } }),
    db.location.findMany({ where: { id: { in: unique(chosen.locationIds) } }, select: { id: true } }),
    db.user.findMany({ where: { id: { in: unique(chosen.userIds).filter((id) => id !== userId) }, username: { not: null } }, select: { id: true } }),
    db.follow.findMany({ where: { followerId: userId }, select: { userId: true, locationId: true, topicId: true } }),
  ]);
  const already = new Set(existing.flatMap((follow) => [follow.userId, follow.locationId, follow.topicId].filter(Boolean)));
  let added = 0;
  for (const topic of topics.filter((item) => !already.has(item.id))) {
    await db.follow.create({ data: { followerId: userId, topicId: topic.id } });
    added += 1;
  }
  for (const place of places.filter((item) => !already.has(item.id))) {
    await db.follow.create({ data: { followerId: userId, locationId: place.id } });
    added += 1;
  }
  for (const person of people.filter((item) => !already.has(item.id))) {
    await db.follow.create({ data: { followerId: userId, userId: person.id } });
    await notify({ userId: person.id, kind: "FOLLOW", actorId: userId });
    added += 1;
  }
  return added;
}
