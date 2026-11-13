// "Lives here" (the owner, 13 November 2026: "a 'lives here' mark (only by choice, never more precise than the
// neighbourhood)", as Nextdoor has it): a report from the place its reporter set as theirs says that they live there,
// if they chose to say so (Settings, Privacy). Only their place's name, as their profile may show it already; never on an
// anonymous post (it would say who wrote it), never for a teen, and never a word about where in the place.

type Author = { livesHere?: boolean | null; homeLocationId?: string | null; teen?: boolean | null } | null | undefined;

/** Whether a post says that its reporter lives in its place. */
export function livesHere(post: { anonymous?: boolean | null; locationId?: string | null; parentId?: string | null; author?: Author }): boolean {
  const author = post.author;
  return Boolean(!post.anonymous && !post.parentId && post.locationId && author?.livesHere && !author.teen && author.homeLocationId === post.locationId);
}
