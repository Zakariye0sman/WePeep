// Clips: pictures and short videos of what is happening where people live, one after another.
//
// A clip is a post (prisma: Post.clip) with one picture, or one video of two minutes at most (CLIP_MAX_SECONDS), and a
// line saying what it shows. It is made with the app's camera (components/camera/capture.tsx) and is everything a post is: it has a place, it can carry claims and
// evidence, it can be replied to, challenged, reported and removed under the same four rules. The feed of clips is
// only another way of reading the same posts.
//
// The feed is in the order things happened: newest first. Nothing about a clip's likes, reposts, comments or views
// moves it.
//
// Since 22 October 2026 (the owner) the clips are a screen of their own, opened from Home, with feeds side by side
// (lib/clips/genres.ts): For you (every clip), Following (the people and places followed), Local (the watcher's own place),
// and one for each genre a clip can be given by the person who posts it.
import type { Prisma } from "@/generated/prisma/client";
import { CLIPS_PER_PAGE } from "@/lib/clips/rules";
import { hideWhoAndWhere, placeShown } from "@/lib/posts/anonymous";
import { madeWithAi } from "@/lib/posts/credibility";
import { captureLabel, type Capture } from "@/lib/posts/capture";
import { isDeveloping, latestPart } from "@/lib/posts/developing";
import type { PostStatus, Stance } from "@/lib/posts/labels";
import { db } from "@/lib/db";
import { FOLLOWING, FOR_YOU, GENRE_PREFIX, LOCAL, genreSlug, isGenre } from "@/lib/clips/genres";
import { take as brake } from "@/lib/moderation/limits";
import { quietFor, quietWhere } from "@/lib/moderation/mutes";

/** What a clip's one file can be. */
const CLIP_KINDS: ("IMAGE" | "VIDEO")[] = ["IMAGE", "VIDEO"];

export type ClipCard = {
  id: string;
  caption: string;
  /** The language the caption is in, once told (lib/posts/translation.ts). */
  language: string | null;
  createdAt: string;
  author: { username: string | null; displayName: string | null; avatarId: string | null; verifiedAs: string | null };
  place: { slug: string; name: string } | null;
  /** When it happened, as its reporter says (null: not said; it was posted at createdAt). */
  happenedAt: string | null;
  /** The genre its reporter gave it (lib/clips/genres.ts), or null. */
  genre: string | null;
  /** Its picture or its video. */
  media: { id: string; kind: "IMAGE" | "VIDEO"; mimeType: string; width: number | null; height: number | null; durationSeconds: number | null; altText: string | null; facesBlurred: boolean; edited: boolean; words: boolean; autoWords: boolean };
  /** It shows injury, violence or death: covered until the reader chooses to see it. */
  sensitive: boolean;
  /** Made or changed with AI (as its author or a moderator said, or its file's credentials: lib/posts/credibility.ts). */
  aiMade: boolean;
  /** A moderator added context to it (after it was reported as false or misleading): on its page. */
  context: boolean;
  /** Its label, and whether it is firsthand, analysis or opinion (lib/posts/labels.ts). */
  status: PostStatus;
  stance: Stance | null;
  /** Where it was made: on scene, or uploaded and not recorded in the app (lib/posts/capture.ts). */
  capture: Capture | null;
  /** Still changing (lib/posts/developing.ts). */
  developing: boolean;
  /** How many say "I saw this too", and whether the person looking does (lib/posts/corroboration.ts). */
  witnesses: number;
  corroborated: boolean;
  likes: number;
  /** Everything said under it that is still there: comments, and the answers to them (lib/posts/comments.ts). */
  comments: number;
  reposts: number;
  claims: number;
  /** Whether the person looking has liked it, reposted it, or saved it (always false for a visitor). */
  liked: boolean;
  reposted: boolean;
  saved: boolean;
  /** How many times it was watched (two seconds or more on the screen): shown, never used to place anything. */
  views: number;
  /** Whether the person looking made it (nobody reposts their own). */
  mine: boolean;
  /** The reader may save a copy of it, with its credit (lib/media/credit-copy.tsx). */
  mayCopy: boolean;
  /**
   * The post it was made to answer ("Respond with footage": it quotes it): who wrote it, or that it is gone. Null for
   * a clip that answers nothing.
   */
  answering: { id: string | null; authorId: string | null; by: string; clip: boolean; gone: "deleted" | "taken down" | null } | null;
};

/**
 * A page of clips. `next`: the clip to carry on after, or null at the end. `empty`, when there are none, says why for
 * a feed that needs something of the watcher's: "sign in" (Following, Local), "no place" (Local, with no place of
 * their own), "nothing followed" (Following).
 */
export type ClipPage = { clips: ClipCard[]; next: string | null; empty?: "sign in" | "no place" | "nothing followed" };

/** Which clips a feed holds (lib/clips/genres.ts), or why it holds none for this watcher. */
async function sectionWhere(section: string, viewerId: string | null | undefined): Promise<Prisma.PostWhereInput | NonNullable<ClipPage["empty"]>> {
  if (section === FOLLOWING) {
    if (!viewerId) return "sign in";
    if ((await db.follow.count({ where: { followerId: viewerId, topicId: null } })) === 0) return "nothing followed";
    // (never an anonymous clip for whom it is by, nor one whose place is still held back for where: lib/posts/anonymous.ts)
    return { OR: [{ author: { followers: { some: { followerId: viewerId } } }, anonymous: false }, { AND: [{ location: { followers: { some: { followerId: viewerId } } } }, placeShown()] }] };
  }
  if (section === LOCAL) {
    if (!viewerId) return "sign in";
    const home = (await db.user.findUnique({ where: { id: viewerId }, select: { homeLocationId: true } }))?.homeLocationId;
    if (!home) return "no place";
    return { AND: [{ location: { OR: [{ id: home }, { parentId: home }] } }, placeShown()] };
  }
  if (section !== FOR_YOU && isGenre(section)) return { topic: { slug: genreSlug(section) } };
  return {};
}

/**
 * A page of clips, newest first. `after`: the last clip of the page before (its id). `placeSlug`: only clips from
 * that place. `section`: one of the clips' feeds (For you when none). Removed posts, replies, and pictures or videos
 * the site is still working on are never in it.
 */
export async function clipFeed(request: { after?: string | null; placeSlug?: string | null; viewerId?: string | null; take?: number; section?: string | null } = {}): Promise<ClipPage> {
  const take = Math.min(Math.max(request.take ?? CLIPS_PER_PAGE, 1), 24);
  const after = request.after ? await db.post.findUnique({ where: { id: request.after }, select: { id: true } }) : null;
  const within = await sectionWhere(request.section ?? FOR_YOU, request.viewerId);
  if (typeof within === "string") return { clips: [], next: null, empty: within };
  const keep = quietWhere(await quietFor(request.viewerId));   // (what the reader muted stays out: lib/moderation/mutes.ts)
  // (and, if they chose so, what nobody has checked yet: Settings, "Content and feed")
  const checkedOnly = request.viewerId ? Boolean((await db.user.findUnique({ where: { id: request.viewerId }, select: { hideUnverified: true } }))?.hideUnverified) : false;
  const rows = await db.post.findMany({
    where: {
      AND: [
        {
          clip: true,
          parentId: null,
          removedAt: null,
          media: { some: { kind: { in: CLIP_KINDS }, status: "READY" } },
          ...(request.placeSlug ? { location: { slug: request.placeSlug } } : {}),
        },
        request.placeSlug ? placeShown() : {},
        within,
        keep,
        checkedOnly ? { status: { not: "UNVERIFIED" } } : {},
        // (what they said they are not interested in: lib/posts/not-interested.ts)
        request.viewerId ? { notInterested: { none: { userId: request.viewerId } } } : {},
      ],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: take + 1,
    ...(after ? { cursor: { id: after.id }, skip: 1 } : {}),
    select: CLIP_SELECT,
  });
  return { clips: await cardsOf(rows.slice(0, take), request.viewerId), next: rows.length > take ? rows[take - 1].id : null };
}

/** One clip, as the feed shows it (the one tapped on Home, which the clips start from), or null if it is not one. */
export async function clipById(id: string, viewerId?: string | null): Promise<ClipCard | null> {
  const keep = quietWhere(await quietFor(viewerId));
  const row = await db.post.findFirst({
    where: { AND: [{ id, clip: true, parentId: null, removedAt: null, media: { some: { kind: { in: CLIP_KINDS }, status: "READY" } } }, keep] },
    select: CLIP_SELECT,
  });
  return row ? (await cardsOf([row], viewerId))[0] : null;
}

const CLIP_SELECT = {
  id: true,
  body: true,
  language: true,
  createdAt: true,
  eventAt: true,
  topic: { select: { slug: true } },
  authorId: true,
  // (as "Anonymous source", and when its place may be said: lib/posts/anonymous.ts)
  anonymous: true,
  placeShownAt: true,
  views: true,
  sensitive: true,
  aiMade: true,
  contextNote: true,
  status: true,
  stance: true,
  editedAt: true,
  statusAt: true,
  thread: { where: { removedAt: null }, orderBy: { createdAt: "desc" }, take: 5, select: { createdAt: true, authorId: true, anonymous: true, parent: { select: { authorId: true, anonymous: true } } } },
  quoted: true,
  quoteOf: { select: { id: true, clip: true, removedAt: true, anonymous: true, author: { select: { id: true, username: true, displayName: true } } } },
  author: { select: { username: true, displayName: true, avatarId: true, verifiedAs: true, allowCopies: true } },
  location: { select: { slug: true, name: true } },
  media: { where: { kind: { in: CLIP_KINDS }, status: "READY" }, orderBy: { createdAt: "asc" }, take: 1, select: { id: true, kind: true, mimeType: true, width: true, height: true, durationSeconds: true, altText: true, faceBlurApplied: true, edits: true, words: true, autoWords: true, provenance: true, capturedInApp: true, capturedDistance: true } },
  _count: { select: { votes: { where: { kind: "LIKE" } }, thread: { where: { removedAt: null } }, claims: true } },
} satisfies Prisma.PostSelect;

type ClipRow = Prisma.PostGetPayload<{ select: typeof CLIP_SELECT }>;

/** The clips as the feed shows them, with what the watcher has done to each (liked, reposted, saved). */
async function cardsOf(shown: ClipRow[], viewerId: string | null | undefined): Promise<ClipCard[]> {
  const request = { viewerId };
  const ids = shown.map((row) => row.id);
  const [reposts, witnessed, marks, saves] = await Promise.all([
    ids.length ? db.vote.groupBy({ by: ["postId"], where: { kind: "REPOST", postId: { in: ids } }, _count: { _all: true } }) : [],
    ids.length ? db.vote.groupBy({ by: ["postId"], where: { kind: "CORROBORATE", postId: { in: ids } }, _count: { _all: true } }) : [],
    request.viewerId && ids.length ? db.vote.findMany({ where: { userId: request.viewerId, kind: { in: ["LIKE", "REPOST", "CORROBORATE"] }, postId: { in: ids } }, select: { postId: true, kind: true } }) : [],
    request.viewerId && ids.length ? db.save.findMany({ where: { userId: request.viewerId, postId: { in: ids } }, select: { postId: true } }) : [],
  ]);
  const saved = new Set(saves.map((save) => save.postId));
  const reposted = new Map(reposts.map((group) => [group.postId, group._count._all]));
  const witnesses = new Map(witnessed.map((group) => [group.postId, group._count._all]));
  const marked = (kind: "LIKE" | "REPOST" | "CORROBORATE", id: string) => marks.some((mark) => mark.kind === kind && mark.postId === id);
  const now = new Date();
  // (an anonymous clip shows nobody in particular, and a place still held back is not said: lib/posts/anonymous.ts)
  return hideWhoAndWhere(shown, viewerId, now).map((row) => ({
      id: row.id,
      caption: row.body,
      language: row.language,
      createdAt: row.createdAt.toISOString(),
      happenedAt: row.eventAt?.toISOString() ?? null,
      genre: row.topic?.slug.startsWith(GENRE_PREFIX) ? row.topic.slug.slice(GENRE_PREFIX.length) : null,
      sensitive: row.sensitive,
      aiMade: madeWithAi({ aiMade: row.aiMade, media: row.media }),
      context: Boolean(row.contextNote),
      status: row.status,
      stance: row.stance,
      capture: captureLabel(row.media),
      developing: isDeveloping({ ...row, latestPartAt: latestPart(row.authorId, row.thread) }, now),
      witnesses: witnesses.get(row.id) ?? 0,
      corroborated: marked("CORROBORATE", row.id),
      author: row.author,
      place: row.location,
      media: {
        id: row.media[0].id,
        kind: row.media[0].kind === "IMAGE" ? "IMAGE" : "VIDEO",
        mimeType: row.media[0].mimeType,
        width: row.media[0].width,
        height: row.media[0].height,
        durationSeconds: row.media[0].durationSeconds,
        altText: row.media[0].altText,
        facesBlurred: row.media[0].faceBlurApplied,
        edited: Boolean(row.media[0].edits),
        words: Boolean(row.media[0].words),
        autoWords: Array.isArray(row.media[0].autoWords) && row.media[0].autoWords.length > 0,
      },
      likes: row._count.votes,
      comments: row._count.thread,
      reposts: reposted.get(row.id) ?? 0,
      claims: row._count.claims,
      liked: marked("LIKE", row.id),
      reposted: marked("REPOST", row.id),
      saved: saved.has(row.id),
      views: row.views,
      mine: row.authorId === request.viewerId,
      mayCopy: row.status !== "FALSE" && (row.authorId === request.viewerId || row.author.allowCopies),
      answering: row.quoted
        ? {
            id: row.quoteOf?.id ?? null,
            authorId: row.quoteOf?.author.id ?? null,
            by: row.quoteOf ? row.quoteOf.author.displayName || (row.quoteOf.author.username ? `@${row.quoteOf.author.username}` : "a reporter") : "",
            clip: row.quoteOf?.clip ?? false,
            gone: !row.quoteOf ? "deleted" : row.quoteOf.removedAt ? "taken down" : null,
          }
        : null,
    }));
}

/**
 * A clip watched (two seconds or more on the screen: the feed asks once a clip a page, components/clips/clip-feed.tsx), or
 * a post opened (two seconds on its page, components/posts/count-view.tsx; since 17 October 2026, for its author's Insights,
 * lib/posts/insights.ts): one more on its count. Only the number is kept, never who; its author's own looking is not counted;
 * a post taken down (or gone) counts nothing. Each account, and each connection of someone not signed in (`from`, a key
 * that stands for its address: lib/moderation/limits.ts, addressKey), is held to the brake on views, so that a count can
 * not be run up by asking again and again. Returns the count as it is now, or null.
 */
export async function countView(postId: string, viewerId?: string | null, from?: string | null): Promise<number | null> {
  const who = viewerId ?? from;
  if (who) brake("view", who);
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, removedAt: true, views: true } });
  if (!post || post.removedAt) return null;
  if (viewerId && post.authorId === viewerId) return post.views;
  return (await db.post.update({ where: { id: postId }, data: { views: { increment: 1 } }, select: { views: true } })).views;
}
