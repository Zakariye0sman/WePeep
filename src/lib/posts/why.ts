// "Why am I seeing this post?" (the owner, 6 November 2026, as Facebook, Instagram and TikTok answer it from a post's
// menu): which of its feed's own reasons a post meets, for the person asking, in plain words. The feeds are made in
// lib/posts/queries.ts (feed); nothing here ranks anything. It never says more than the post itself shows: not who wrote
// an anonymous post, nor a place still held back (lib/posts/anonymous.ts).
import { db } from "@/lib/db";
import { placeHeld } from "@/lib/posts/anonymous";
import { hashtagsIn, normalTag } from "@/lib/posts/tags";
import { translate, type Words } from "@/lib/site/i18n";

const english: Words = (phrase, values) => translate("en", phrase, values);

/** The feeds a post's menu can be asked about: Home's two, and Discover's list. */
export const WHY_FEEDS = ["following", "breaking", "nearby"] as const;
export type WhyFeed = (typeof WHY_FEEDS)[number];

const FEED_WORDS: Record<WhyFeed, string> = {
  following: "Following is everything from the people, places, hashtags and communities you follow, newest first.",
  breaking: "Breaking is every new report as it comes in, newest first, from accounts more than a day old. Likes and views play no part in it.",
  nearby: "Nearby is what is reported around your place: the better supported, the closer and the newer first, and reporters with a good record.",
};

/** `t`: the reader's words (lib/site/i18n.ts), English when not given. */
export async function whyShown(postId: string, viewerId: string | null, feed: WhyFeed, now = new Date(), t: Words = english): Promise<string[]> {
  const post = await db.post.findUnique({
    where: { id: postId },
    select: {
      authorId: true, anonymous: true, headline: true, body: true, placeShownAt: true, locationId: true, communityId: true,
      author: { select: { username: true } }, location: { select: { name: true } }, community: { select: { name: true } },
    },
  });
  if (!post) return [];
  const reasons: string[] = [];
  if (viewerId && post.authorId === viewerId) reasons.push(t("It is your own post."));
  // (where it is from, unless that is still held back; who wrote it, unless they posted it as an anonymous source)
  const place = post.location && !placeHeld(post, now) ? post.location.name : null;
  if (feed === "nearby") {
    const home = viewerId ? (await db.user.findUnique({ where: { id: viewerId }, select: { homeLocation: { select: { name: true } } } }))?.homeLocation?.name : null;
    reasons.push(place && home && place !== home ? t("It was reported from {place}, near your place, {home}.", { place, home }) : home ? t("It was reported around your place, {home}.", { home }) : t("It was reported around your place."));
  }
  if (feed === "following" && viewerId) {
    const tags = hashtagsIn(`${post.headline ?? ""} ${post.body}`).map(normalTag);
    const [follows, joined] = await Promise.all([
      db.follow.findMany({ where: { followerId: viewerId }, select: { userId: true, locationId: true, tag: true } }),
      post.communityId ? db.communityMember.findFirst({ where: { userId: viewerId, communityId: post.communityId }, select: { userId: true } }) : null,
    ]);
    const people = follows.flatMap((follow) => (follow.userId ? [follow.userId] : []));
    if (!post.anonymous && people.includes(post.authorId) && post.author.username) reasons.push(t("You follow @{name}.", { name: post.author.username }));
    if (place && follows.some((follow) => follow.locationId === post.locationId)) reasons.push(t("You follow {place}.", { place }));
    for (const tag of tags) if (follows.some((follow) => follow.tag === tag)) reasons.push(t("You follow #{tag}.", { tag }));
    if (joined && post.community) reasons.push(t("You joined {name}.", { name: post.community.name }));
    const repost = people.length ? await db.vote.findFirst({ where: { kind: "REPOST", postId, userId: { in: people } }, orderBy: { createdAt: "desc" }, select: { user: { select: { username: true } } } }) : null;
    if (repost?.user.username) reasons.push(t("@{name} reposted it, and you follow them.", { name: repost.user.username }));
  }
  reasons.push(t(FEED_WORDS[feed]));
  return reasons;
}
