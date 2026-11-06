// Reading posts: the feeds, one post with everything on it, a profile's record.
//
// The feeds order posts by evidence and time only. Likes and reply counts are fetched to be SHOWN on a card; they are
// never part of an `orderBy` or of any score here.
import type { Prisma } from "@/generated/prisma/client";
import type { ClaimStatus } from "@/lib/claims/status";
import { db } from "@/lib/db";
import { breakdown as breakdownSchema, type Breakdown } from "@/lib/factcheck/schema";
import { quietFor, quietWhere, type Quiet } from "@/lib/moderation/mutes";
import { hideWhoAndWhere, placeShown } from "@/lib/posts/anonymous";
import { hashtagsIn } from "@/lib/posts/tags";
import { coAuthorsSelect } from "@/lib/posts/collaborators";
import { metresBetween } from "@/lib/posts/capture";
import { localScore, NEARBY_KM, nearbyScore, WIDE_FEED_THRESHOLD, type LabelRecord } from "@/lib/posts/ranking";

export const FEED_TABS = ["breaking", "nearby", "local", "corroborated", "following"] as const;
export type FeedTab = (typeof FEED_TABS)[number];

export const PAGE_SIZE = 20;
/** How old an account must be before its reports are carried in Breaking. */
export const BREAKING_ACCOUNT_HOURS = 24;
const oldEnough = (now: Date) => new Date(now.getTime() - BREAKING_ACCOUNT_HOURS * 3_600_000);
/** How many recent posts a time-ordered feed looks at before ordering them. */
const WINDOW = 300;

/** The post a copied file first appeared in, to credit its reporter ("First posted by"). */
const originalSelect = { id: true, removedAt: true, anonymous: true, author: { select: { username: true, displayName: true } } } satisfies Prisma.PostSelect;

export const cardSelect = {
  id: true,
  // (a lost or found pet, or a missing person: components/posts/appeal-mark.tsx)
  appeal: true,
  appealClosedAt: true,
  // (a tragedy has no like: components/posts/post-card.tsx)
  incident: { select: { serious: true, memorial: true } },
  type: true,
  clip: true,
  parentId: true,
  headline: true,
  body: true,
  language: true,
  createdAt: true,
  eventAt: true,
  visibilityScore: true,
  links: { select: { url: true }, orderBy: { id: "asc" as const }, take: 1 },
  author: { select: { id: true, username: true, displayName: true, avatarId: true, verifiedAs: true, officialAs: true, allowCopies: true } },
  // (posted as "Anonymous source", and when its place may be shown: lib/posts/anonymous.ts, hideWhoAndWhere)
  anonymous: true,
  placeShownAt: true,
  // (a question to people nearby, /ask, and slow mode: lib/posts/slow-mode.ts)
  asking: true,
  slowSeconds: true,
  // (its co-authors, who accepted: lib/posts/collaborators.ts; the community it was posted in)
  collaborators: coAuthorsSelect,
  community: { select: { slug: true, name: true } },
  locationId: true,
  location: { select: { slug: true, name: true } },
  claims: { select: { status: true } },
  // (its label, and whether it is firsthand, analysis or opinion: lib/posts/labels.ts)
  status: true,
  stance: true,
  // (whether it is still developing: its reporter's latest additions, an edit, its label changing: lib/posts/developing.ts)
  editedAt: true,
  statusAt: true,
  thread: { where: { removedAt: null }, orderBy: { createdAt: "desc" }, take: 5, select: { createdAt: true, authorId: true, anonymous: true, parent: { select: { authorId: true, anonymous: true } } } },
  // (and, for each file, whether the app's camera recorded it and how near the place, and who posted it first if it
  // was someone else: lib/posts/capture.ts, lib/media/originals.ts)
  media: {
    select: { id: true, kind: true, altText: true, width: true, height: true, edits: true, words: true, provenance: true, capturedInApp: true, capturedDistance: true, original: { select: { post: { select: originalSelect } } } },
    where: { status: "READY" },
    orderBy: { createdAt: "asc" },
    take: 10,
  },
  // (made with AI, and context a moderator added: components/posts/credibility.tsx)
  aiMade: true,
  contextNote: true,
  // (a poll's answers with how many chose each, and the post it quotes: components/posts/poll.tsx, components/posts/quoted-post.tsx)
  poll: { select: { id: true, closesAt: true, options: { orderBy: { position: "asc" }, select: { id: true, text: true, _count: { select: { votes: true } } } } } },
  sensitive: true,
  event: { select: { id: true, startsAt: true, endsAt: true, place: true } },
  quoted: true,
  quoteOf: { select: { id: true, headline: true, body: true, removedAt: true, clip: true, createdAt: true, anonymous: true, author: { select: { id: true, username: true, displayName: true, avatarId: true } }, media: { where: { status: "READY" }, orderBy: { createdAt: "asc" }, take: 1, select: { id: true, kind: true, altText: true } } } },
  // (the whole discussion under it, and the parts of its thread among them: lib/posts/threads.ts)
  threadParts: true,
  _count: { select: { replies: { where: { removedAt: null } }, thread: { where: { removedAt: null } }, votes: { where: { kind: "LIKE" } } } },
} satisfies Prisma.PostSelect;

/** A post as a feed shows it; in Following and on a profile, with who put it there by reposting it. */
export type PostCard = Prisma.PostGetPayload<{ select: typeof cardSelect }> & { repostedBy?: { username: string | null; displayName: string | null } };

/** A top-level post that has not been taken down. */
const live = { parentId: null, removedAt: null } satisfies Prisma.PostWhereInput;

/**
 * The latest posts with any of these hashtags (their ids), each checked for the tag itself, as a tag's page does, so that
 * "#flood" followed never brings "#flooding": what the tags someone follows add to Following (lib/posts/tags.ts).
 */
export async function postIdsTagged(tags: readonly string[], since?: Date, take = 200): Promise<string[]> {
  if (tags.length === 0) return [];
  const found = await db.post.findMany({
    where: { ...live, ...(since ? { createdAt: { gt: since } } : {}), OR: tags.flatMap((tag) => [{ body: { contains: `#${tag}`, mode: "insensitive" as const } }, { headline: { contains: `#${tag}`, mode: "insensitive" as const } }]) },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, headline: true, body: true },
  });
  return found.filter((post) => hashtagsIn(`${post.headline ?? ""} ${post.body}`).some((tag) => tags.includes(tag))).map((post) => post.id);
}
const REPORTS = ["REPORT", "FOOTAGE", "LOCAL_ISSUE"] as const;

/**
 * Posts, and what certain people reposted, as one list, newest first: the Following feed and a profile. A post stands
 * at the time it was posted, or, when one of those people reposted it since, at the time of the latest repost (and
 * then says whose). A post is in the list once. Returned from the start of the page asked for, with one card more than
 * a page when there are more.
 */
async function withReposts(where: Prisma.PostWhereInput, reposters: string[], page: number, keep: Prisma.PostWhereInput = {}): Promise<PostCard[]> {
  const upTo = (page + 1) * PAGE_SIZE + 1;
  const [posts, reposts] = await Promise.all([
    db.post.findMany({ where: { AND: [where, keep] }, orderBy: { createdAt: "desc" }, take: upTo, select: cardSelect }),
    reposters.length
      ? db.vote.findMany({
          where: { kind: "REPOST", userId: { in: reposters }, post: { AND: [live, keep] } },
          orderBy: { createdAt: "desc" },
          distinct: ["postId"],   // (the latest repost of each post, when several of them reposted it)
          take: upTo,
          select: { createdAt: true, user: { select: { username: true, displayName: true } }, post: { select: cardSelect } },
        })
      : [],
  ]);
  const listed = new Map<string, { card: PostCard; at: number }>(posts.map((post) => [post.id, { card: post, at: post.createdAt.getTime() }]));
  for (const repost of reposts) {
    if (repost.post) listed.set(repost.post.id, { card: { ...repost.post, repostedBy: repost.user }, at: repost.createdAt.getTime() });
  }
  return [...listed.values()].sort((a, b) => b.at - a.at || (a.card.id < b.card.id ? 1 : -1)).slice(page * PAGE_SIZE, upTo).map(({ card }) => card);
}

export type FeedRequest = { tab: FeedTab; viewerId?: string | null; placeId?: string | null; page?: number; now?: Date };
export type Feed = { posts: PostCard[]; hasMore: boolean; empty: "sign-in" | "no-place" | "nothing-followed" | null; place?: string };

const paged = (posts: PostCard[], page: number): Feed => ({ posts: posts.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), hasMore: posts.length > (page + 1) * PAGE_SIZE, empty: null });

export async function feed(request: FeedRequest): Promise<Feed> {
  const found = await feedOf(request);
  // (an anonymous post shows nobody in particular, and a place still held back is not said: lib/posts/anonymous.ts)
  return { ...found, posts: hideWhoAndWhere(found.posts, request.viewerId, request.now) };
}

async function feedOf(request: FeedRequest): Promise<Feed> {
  const page = Math.max(0, Math.floor(request.page ?? 0));
  const now = request.now ?? new Date();
  // (what the reader muted, people and words, stays out of every feed: lib/moderation/mutes.ts; and, if they chose so,
  // every report nobody has checked yet: Settings, "Content and feed")
  const quiet = await quietFor(request.viewerId);
  const checkedOnly = request.viewerId ? Boolean((await db.user.findUnique({ where: { id: request.viewerId }, select: { hideUnverified: true } }))?.hideUnverified) : false;
  const unchecked: Prisma.PostWhereInput = checkedOnly ? { status: { not: "UNVERIFIED" } } : {};
  // (and what they said they are not interested in: lib/posts/not-interested.ts)
  const unwanted: Prisma.PostWhereInput = request.viewerId ? { notInterested: { none: { userId: request.viewerId } } } : {};
  const keep: Prisma.PostWhereInput = { AND: [quietWhere(quiet), unchecked, unwanted] };

  if (request.tab === "breaking") {
    // The newest reports first, in the order they came (the owner's spec, 29 October 2026: "During breaking events,
    // switch to chronological order"); of two posted at the same moment, the better evidenced first. A report shown to
    // be false is not carried here, where news spreads fastest: it stays on its page, its place and its author's profile.
    const posts = await db.post.findMany({
      // (an account made in the last day is not carried here: the spec's "Account age or reporter level required before
      // posting to Breaking". Its post is up, on its page, its place and its profile, and its author sees it here too.)
      where: { AND: [{ ...live, asking: false, type: { in: [...REPORTS] }, status: { not: "FALSE" }, OR: [{ author: { createdAt: { lt: oldEnough(now) } } }, ...(request.viewerId ? [{ authorId: request.viewerId }] : [])] }, keep] },
      orderBy: [{ createdAt: "desc" }, { visibilityScore: "desc" }],
      skip: page * PAGE_SIZE,
      take: PAGE_SIZE + 1,
      select: cardSelect,
    });
    return { posts: posts.slice(0, PAGE_SIZE), hasMore: posts.length > PAGE_SIZE, empty: null };
  }

  if (request.tab === "nearby") {
    if (!request.viewerId) return { posts: [], hasMore: false, empty: "sign-in" };
    const home = (await db.user.findUnique({ where: { id: request.viewerId }, select: { homeLocation: { select: { id: true, name: true, latitude: true, longitude: true } } } }))?.homeLocation;
    if (!home) return { posts: [], hasMore: false, empty: "no-place" };
    return { ...paged(await nearbyPosts(home, now, quiet, unchecked), page), place: home.name };
  }

  if (request.tab === "local") {
    if (!request.placeId) return { posts: [], hasMore: false, empty: request.viewerId ? "no-place" : "sign-in" };
    return paged(await placePosts(request.placeId, now, quiet, unchecked), page);
  }

  if (request.tab === "corroborated") {
    // Best evidenced first. Only posts whose evidence carries them into the wide feeds.
    const posts = await db.post.findMany({
      where: { AND: [{ ...live, visibilityScore: { gte: WIDE_FEED_THRESHOLD } }, keep] },
      orderBy: [{ visibilityScore: "desc" }, { createdAt: "desc" }],
      skip: page * PAGE_SIZE,
      take: PAGE_SIZE + 1,
      select: cardSelect,
    });
    return { posts: posts.slice(0, PAGE_SIZE), hasMore: posts.length > PAGE_SIZE, empty: null };
  }

  // Following: everything from the people and places someone chose, and what those people reposted, newest first.
  // What they chose to follow is shown whatever its score; this is the one feed that is not weighted.
  if (!request.viewerId) return { posts: [], hasMore: false, empty: "sign-in" };
  const [follows, joined] = await Promise.all([
    db.follow.findMany({ where: { followerId: request.viewerId, OR: [{ userId: { not: null } }, { locationId: { not: null } }, { tag: { not: null } }] }, select: { userId: true, locationId: true, tag: true } }),
    // (and what is posted in the communities they joined: lib/social/communities.ts)
    db.communityMember.findMany({ where: { userId: request.viewerId }, select: { communityId: true } }),
  ]);
  const pick = (key: "userId" | "locationId" | "tag") => follows.map((follow) => follow[key]).filter((id): id is string => Boolean(id));
  if (follows.length === 0 && joined.length === 0) return { posts: [], hasMore: false, empty: "nothing-followed" };
  // (and the posts with the hashtags they follow, the latest of them; an anonymous one says nobody's name, as on the tag's page)
  const tagged = await postIdsTagged(pick("tag"));
  const reposters = pick("userId").filter((id) => !quiet.people.includes(id));
  // (never an anonymous post for whom it is by, nor one from a place whose place is still held back: either would say)
  const posts = await withReposts({ ...live, OR: [{ authorId: { in: pick("userId") }, anonymous: false }, { AND: [{ OR: [{ locationId: { in: pick("locationId") } }, { communityId: { in: joined.map((row) => row.communityId) } }, { id: { in: tagged } }] }, placeShown(now)] }] }, reposters, page, keep);
  return { posts: posts.slice(0, PAGE_SIZE), hasMore: posts.length > PAGE_SIZE, empty: null };
}

/**
 * How many posts have come into a feed since a moment (when the reader's page was drawn): what the "New posts" button
 * says (components/feed/new-posts.tsx). Breaking and Following only, the feeds a new post comes into at the top; the
 * reader's own posts are not news to them.
 */
export async function newPostsSince(request: { tab: FeedTab; viewerId?: string | null; since: Date }): Promise<number> {
  const recent: Prisma.PostWhereInput = { AND: [{ ...live, createdAt: { gt: request.since }, ...(request.viewerId ? { authorId: { not: request.viewerId } } : {}) }, quietWhere(await quietFor(request.viewerId))] };
  if (request.tab === "breaking") return db.post.count({ where: { ...recent, type: { in: [...REPORTS] }, status: { not: "FALSE" }, author: { createdAt: { lt: oldEnough(new Date()) } } } });
  if (request.tab !== "following" || !request.viewerId) return 0;
  const follows = await db.follow.findMany({ where: { followerId: request.viewerId, OR: [{ userId: { not: null } }, { locationId: { not: null } }, { tag: { not: null } }] }, select: { userId: true, locationId: true, tag: true } });
  const pick = (key: "userId" | "locationId" | "tag") => follows.map((follow) => follow[key]).filter((id): id is string => Boolean(id));
  if (follows.length === 0) return 0;
  const tagged = await postIdsTagged(pick("tag"), request.since);
  return db.post.count({ where: { AND: [recent, { OR: [{ authorId: { in: pick("userId") }, anonymous: false }, { AND: [{ OR: [{ locationId: { in: pick("locationId") } }, { id: { in: tagged } }] }, placeShown()] }] }] } });
}

/** Everything reported from one place: recent first, better evidenced above worse among posts of the same age. */
/** What each of these reporters' posts were labelled, as Nearby weighs it (lib/posts/ranking.ts, trackRecordFactor). */
export async function labelRecords(authorIds: readonly string[]): Promise<Map<string, LabelRecord>> {
  const records = new Map<string, LabelRecord>(authorIds.map((id) => [id, { verified: 0, disputed: 0, false: 0 }]));
  if (authorIds.length === 0) return records;
  // (an anonymous post is not part of anyone's record: lib/posts/anonymous.ts)
  const counts = await db.post.groupBy({ by: ["authorId", "status"], where: { authorId: { in: [...authorIds] }, parentId: null, removedAt: null, anonymous: false, status: { not: "UNVERIFIED" } }, _count: { _all: true } });
  for (const row of counts) {
    const record = records.get(row.authorId)!;
    if (row.status === "VERIFIED") record.verified += row._count._all;
    else if (row.status === "DISPUTED") record.disputed += row._count._all;
    else if (row.status === "FALSE") record.false += row._count._all;
  }
  return records;
}

/**
 * Nearby: the recent posts from the reader's place and the places within NEARBY_KM of it, ranked by accuracy,
 * relevance, recency and their reporters' track record (lib/posts/ranking.ts, nearbyScore). A place the map has no point
 * for yet is near only itself.
 */
export async function nearbyPosts(home: { id: string; latitude: number | null; longitude: number | null }, now = new Date(), quiet?: Quiet, also: Prisma.PostWhereInput = {}): Promise<PostCard[]> {
  const distances = new Map<string, number>([[home.id, 0]]);
  if (home.latitude !== null && home.longitude !== null) {
    const across = NEARBY_KM / 111;
    const along = NEARBY_KM / (111.32 * Math.max(0.05, Math.cos((home.latitude * Math.PI) / 180)));
    const around = await db.location.findMany({
      where: { latitude: { gte: home.latitude - across, lte: home.latitude + across }, longitude: { gte: home.longitude - along, lte: home.longitude + along } },
      select: { id: true, latitude: true, longitude: true },
      take: 500,
    });
    for (const place of around) {
      const km = metresBetween({ latitude: home.latitude, longitude: home.longitude }, { latitude: place.latitude!, longitude: place.longitude! }) / 1000;
      if (km <= NEARBY_KM && !distances.has(place.id)) distances.set(place.id, km);
    }
  }
  const recent = await db.post.findMany({
    where: { AND: [{ ...live, locationId: { in: [...distances.keys()] } }, placeShown(now), quiet ? quietWhere(quiet) : {}, also] },
    orderBy: { createdAt: "desc" },
    take: WINDOW,
    select: cardSelect,
  });
  const tracks = await labelRecords([...new Set(recent.map((post) => post.author.id))]);
  return recent
    .map((post) => ({
      post,
      // (an anonymous post is weighed on its own, without its reporter's record)
      score: nearbyScore({ visibilityScore: post.visibilityScore, postedAt: post.createdAt, status: post.status, distanceKm: distances.get(post.locationId ?? "") ?? 0, track: post.anonymous ? { verified: 0, disputed: 0, false: 0 } : tracks.get(post.author.id)! }, now),
    }))
    .sort((a, b) => b.score - a.score || b.post.createdAt.getTime() - a.post.createdAt.getTime())
    .map(({ post }) => post);
}

export async function placePosts(placeId: string, now = new Date(), quiet?: Quiet, also: Prisma.PostWhereInput = {}): Promise<PostCard[]> {
  const recent = await db.post.findMany({ where: { AND: [{ ...live, locationId: placeId }, placeShown(now), quiet ? quietWhere(quiet) : {}, also] }, orderBy: { createdAt: "desc" }, take: WINDOW, select: cardSelect });
  return recent
    .map((post) => ({ post, score: localScore(post.visibilityScore, post.createdAt, now) }))
    .sort((a, b) => b.score - a.score || b.post.createdAt.getTime() - a.post.createdAt.getTime())
    .map(({ post }) => post);
}

// ---------------------------------------------------------------- one post

const attachedSelect = {
  id: true,
  type: true,
  url: true,
  title: true,
  createdAt: true,
  mediaId: true,
  linkedPostId: true,
  media: { select: { id: true, kind: true, altText: true } },
  linkedPost: { select: { id: true, headline: true, body: true, removedAt: true, author: { select: { username: true } } } },
  source: { select: { name: true, kind: true, group: { select: { name: true, kind: true } } } },
  submittedBy: { select: { id: true, username: true } },
  _count: { select: { votes: { where: { kind: "HELPFUL_EVIDENCE" } } } },
} as const;

const claimInclude = {
  evidence: { select: { ...attachedSelect, note: true }, orderBy: { createdAt: "asc" } },
  counterEvidence: { select: { ...attachedSelect, explanation: true }, orderBy: { createdAt: "asc" } },
  factChecks: {
    orderBy: { version: "desc" },
    select: {
      id: true,
      version: true,
      rating: true,
      confidence: true,
      breakdown: true,
      provider: true,
      model: true,
      inputHash: true,
      createdAt: true,
      supersededAt: true,
      flags: { orderBy: { createdAt: "desc" }, select: { id: true, status: true, reason: true, resolution: true, createdAt: true, resolvedAt: true, raisedBy: { select: { username: true } } } },
    },
  },
} satisfies Prisma.ClaimInclude;

const postInclude = {
  author: { select: { id: true, username: true, displayName: true, avatarId: true, verifiedAs: true, officialAs: true, allowCopies: true } },
  collaborators: coAuthorsSelect,
  community: { select: { slug: true, name: true } },
  location: { select: { id: true, slug: true, name: true, latitude: true, longitude: true } },
  media: {
    where: { status: "READY" },
    orderBy: { createdAt: "asc" },
    select: { id: true, kind: true, mimeType: true, altText: true, width: true, height: true, durationSeconds: true, trimmedFrom: true, capturedAt: true, faceBlurApplied: true, edits: true, words: true, provenance: true, signedBySite: true, capturedInApp: true, capturedDistance: true, original: { select: { post: { select: originalSelect } } } },
  },
  links: { select: { id: true, url: true, title: true, source: { select: { name: true } } } },
  claims: { orderBy: { position: "asc" }, include: claimInclude },
  challengesClaim: { select: { id: true, text: true, postId: true } },
  // (the event it is a report of: lib/events)
  incident: { select: { id: true, title: true, mergedIntoId: true, serious: true, memorial: true } },
  poll: { select: { id: true, closesAt: true, options: { orderBy: { position: "asc" }, select: { id: true, text: true, _count: { select: { votes: true } } } } } },
  event: { select: { id: true, startsAt: true, endsAt: true, place: true } },
  quoteOf: { select: { id: true, headline: true, body: true, removedAt: true, clip: true, createdAt: true, anonymous: true, author: { select: { id: true, username: true, displayName: true, avatarId: true } }, media: { where: { status: "READY" }, orderBy: { createdAt: "asc" }, take: 1, select: { id: true, kind: true, altText: true } } } },
  _count: { select: { votes: { where: { kind: "LIKE" } } } },
} satisfies Prisma.PostInclude;

export type FullPost = Prisma.PostGetPayload<{ include: typeof postInclude }>;
export type FullClaim = FullPost["claims"][number];
export type AttachedRow = FullClaim["evidence"][number] | FullClaim["counterEvidence"][number];

/** The stored analysis of a claim, if it is in a shape this version can show. */
export function readBreakdown(value: unknown): Breakdown | null {
  const parsed = breakdownSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** A post with everything on it, and its thread (every reply, oldest first). Null when there is no such post. */
export async function getPost(id: string): Promise<{ post: FullPost; replies: FullPost[]; root: { id: string; authorId: string; headline: string | null; body: string } | null } | null> {
  const post = await db.post.findUnique({ where: { id }, include: postInclude });
  if (!post) return null;
  const threadRoot = post.rootId ?? post.id;
  const [replies, root] = await Promise.all([
    post.rootId ? db.post.findMany({ where: { parentId: post.id }, orderBy: { createdAt: "asc" }, include: postInclude }) : db.post.findMany({ where: { rootId: threadRoot }, orderBy: { createdAt: "asc" }, include: postInclude }),
    post.rootId ? db.post.findUnique({ where: { id: post.rootId }, select: { id: true, authorId: true, headline: true, body: true } }) : null,
  ]);
  return { post, replies, root };
}

/** What the viewer has already done on these posts and evidence, so buttons show their state. */
export async function viewerMarks(viewerId: string | null, posts: FullPost[]): Promise<{ liked: Set<string>; helpful: Set<string>; saved: Set<string> }> {
  if (!viewerId || posts.length === 0) return { liked: new Set(), helpful: new Set(), saved: new Set() };
  const evidenceIds = posts.flatMap((post) => post.claims.flatMap((claim) => claim.evidence.map((item) => item.id)));
  const counterIds = posts.flatMap((post) => post.claims.flatMap((claim) => claim.counterEvidence.map((item) => item.id)));
  const votes = await db.vote.findMany({
    where: { userId: viewerId, OR: [{ kind: "LIKE", postId: { in: posts.map((post) => post.id) } }, { kind: "HELPFUL_EVIDENCE", evidenceId: { in: evidenceIds } }, { kind: "HELPFUL_EVIDENCE", counterEvidenceId: { in: counterIds } }] },
    select: { postId: true, evidenceId: true, counterEvidenceId: true },
  });
  const saves = await db.save.findMany({ where: { userId: viewerId, postId: { in: posts.map((post) => post.id) } }, select: { postId: true } });
  return {
    liked: new Set(votes.map((vote) => vote.postId).filter((id): id is string => Boolean(id))),
    helpful: new Set(votes.map((vote) => vote.evidenceId ?? vote.counterEvidenceId).filter((id): id is string => Boolean(id))),
    saved: new Set(saves.map((save) => save.postId)),
  };
}

// ---------------------------------------------------------------- a person's record

export type TrackRecord = {
  posts: number;
  claims: number;
  byStatus: Record<ClaimStatus, number>;
  /** Evidence this person attached to other people's claims, and counter-evidence to any claim. */
  evidenceGiven: number;
  challengesMade: number;
  /** "This evidence helped" marks on what they attached. */
  helpfulMarks: number;
};

/** What someone's claims have come to: counts by badge, from the database as it stands. Not a score, and not a rank. */
export async function trackRecord(userId: string): Promise<TrackRecord> {
  const [posts, grouped, evidenceGiven, challengesMade, helpfulOnEvidence, helpfulOnCounter] = await Promise.all([
    db.post.count({ where: { authorId: userId, removedAt: null, parentId: null, anonymous: false } }),
    db.claim.groupBy({ by: ["status"], where: { post: { authorId: userId, removedAt: null, anonymous: false } }, _count: { _all: true } }),
    db.evidence.count({ where: { submittedById: userId, claim: { post: { authorId: { not: userId } } } } }),
    db.counterEvidence.count({ where: { submittedById: userId } }),
    db.vote.count({ where: { kind: "HELPFUL_EVIDENCE", evidence: { submittedById: userId } } }),
    db.vote.count({ where: { kind: "HELPFUL_EVIDENCE", counterEvidence: { submittedById: userId } } }),
  ]);
  const byStatus: Record<ClaimStatus, number> = { UNSUPPORTED: 0, SUPPORTED: 0, CORROBORATED: 0, DISPUTED: 0, CONTRADICTED: 0 };
  for (const group of grouped) byStatus[group.status as ClaimStatus] = group._count._all;
  return { posts, claims: Object.values(byStatus).reduce((sum, count) => sum + count, 0), byStatus, evidenceGiven, challengesMade, helpfulMarks: helpfulOnEvidence + helpfulOnCounter };
}

/** What a person posted and what they reposted, newest first: a page of it, and one card more when there is more. */
export async function postsBy(userId: string, page = 0): Promise<PostCard[]> {
  return withReposts({ ...live, authorId: userId, anonymous: false }, [userId], page, { NOT: { anonymous: true, authorId: userId } });
}

// ---------------------------------------------------------------- a profile's tabs (the owner, 15 October 2026)

/** How many clips a page of a profile's Clips tab shows (a grid of three across). */
export const CLIP_GRID = 24;

/**
 * A person's own posts, newest first (their clips are in a tab of their own); one card more than a page when there are
 * more. Their anonymous posts only when it is them looking (`mine`), marked so on the card.
 */
export async function profilePosts(userId: string, page = 0, mine = false): Promise<PostCard[]> {
  return db.post.findMany({ where: { ...live, clip: false, OR: [{ authorId: userId, ...(mine ? {} : { anonymous: false }) }, coAuthoredBy(userId)] }, orderBy: { createdAt: "desc" }, skip: Math.max(0, page) * PAGE_SIZE, take: PAGE_SIZE + 1, select: cardSelect });
}

/** Posts someone is a co-author of (they accepted): on their profile as their own are. */
const coAuthoredBy = (userId: string): Prisma.PostWhereInput => ({ collaborators: { some: { userId, acceptedAt: { not: null } } } });

export type ProfileClip = { id: string; caption: string; views: number; media: { id: string; kind: string } | null };

/** A person's clips, newest first, as the Clips tab's grid shows them: what each shows first, and how often it was watched. */
export async function profileClips(userId: string, page = 0, mine = false): Promise<ProfileClip[]> {
  const rows = await db.post.findMany({
    where: { ...live, clip: true, OR: [{ authorId: userId, ...(mine ? {} : { anonymous: false }) }, coAuthoredBy(userId)] },
    orderBy: { createdAt: "desc" },
    skip: Math.max(0, page) * CLIP_GRID,
    take: CLIP_GRID + 1,
    select: { id: true, body: true, views: true, media: { where: { status: "READY", kind: { in: ["IMAGE", "VIDEO"] } }, orderBy: { createdAt: "asc" }, take: 1, select: { id: true, kind: true } } },
  });
  return rows.map((row) => ({ id: row.id, caption: row.body, views: row.views, media: row.media[0] ?? null }));
}

/** What a person reposted, the latest repost first, each saying so. */
export async function profileReposts(userId: string, page = 0): Promise<PostCard[]> {
  const reposts = await db.vote.findMany({
    // (their repost of their own anonymous post would say whose it is: never shown)
    where: { kind: "REPOST", userId, post: { ...live, NOT: { anonymous: true, authorId: userId } } },
    orderBy: { createdAt: "desc" },
    skip: Math.max(0, page) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
    select: { user: { select: { username: true, displayName: true } }, post: { select: cardSelect } },
  });
  return reposts.flatMap((repost) => (repost.post ? [{ ...repost.post, repostedBy: repost.user }] : []));
}

/** One post of a person's own, as a card (the one they pinned), if it is still there. */
export async function cardOf(postId: string, authorId: string): Promise<PostCard | null> {
  return db.post.findFirst({ where: { ...live, id: postId, authorId, anonymous: false }, select: cardSelect });
}
