// Clips: pictures and short videos of what is happening where people live, one after another.
//
// A clip is a post (prisma: Post.clip) with one picture, or one video of two minutes at most (CLIP_MAX_SECONDS), and a
// line saying what it shows. It is made with the app's camera (components/capture.tsx) and is everything a post is: it has a place, it can carry claims and
// evidence, it can be replied to, challenged, reported and removed under the same four rules. The feed of clips is
// only another way of reading the same posts.
//
// The feed is in the order things happened: newest first. Nothing about a clip's likes, reposts, comments or views
// moves it.
import { CLIPS_PER_PAGE } from "@/lib/clips-rules";
import { db } from "@/lib/db";
import { take as brake } from "@/lib/limits";
import { quietFor, quietWhere } from "@/lib/mutes";

/** What a clip's one file can be. */
const CLIP_KINDS: ("IMAGE" | "VIDEO")[] = ["IMAGE", "VIDEO"];

export type ClipCard = {
  id: string;
  caption: string;
  /** The language the caption is in, once told (lib/translation.ts). */
  language: string | null;
  createdAt: string;
  author: { username: string | null; displayName: string | null; avatarId: string | null; verifiedAs: string | null };
  place: { slug: string; name: string } | null;
  /** Its picture or its video. */
  media: { id: string; kind: "IMAGE" | "VIDEO"; mimeType: string; width: number | null; height: number | null; durationSeconds: number | null; altText: string | null; facesBlurred: boolean; edited: boolean };
  /** It shows injury, violence or death: covered until the reader chooses to see it. */
  sensitive: boolean;
  likes: number;
  /** Everything said under it that is still there: comments, and the answers to them (lib/comments.ts). */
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
  /**
   * The post it was made to answer ("Answer with a clip": it quotes it): who wrote it, or that it is gone. Null for
   * a clip that answers nothing.
   */
  answering: { id: string | null; authorId: string | null; by: string; clip: boolean; gone: "deleted" | "taken down" | null } | null;
};

export type ClipPage = { clips: ClipCard[]; next: string | null };

/**
 * A page of clips, newest first. `after`: the last clip of the page before (its id). `placeSlug`: only clips from
 * that place. Removed posts, replies, and pictures or videos the site is still working on are never in it.
 */
export async function clipFeed(request: { after?: string | null; placeSlug?: string | null; viewerId?: string | null; take?: number } = {}): Promise<ClipPage> {
  const take = Math.min(Math.max(request.take ?? CLIPS_PER_PAGE, 1), 24);
  const after = request.after ? await db.post.findUnique({ where: { id: request.after }, select: { id: true } }) : null;
  const keep = quietWhere(await quietFor(request.viewerId));   // (what the reader muted stays out: lib/mutes.ts)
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
        keep,
      ],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: take + 1,
    ...(after ? { cursor: { id: after.id }, skip: 1 } : {}),
    select: {
      id: true,
      body: true,
      language: true,
      createdAt: true,
      authorId: true,
      views: true,
      sensitive: true,
      quoted: true,
      quoteOf: { select: { id: true, clip: true, removedAt: true, author: { select: { id: true, username: true, displayName: true } } } },
      author: { select: { username: true, displayName: true, avatarId: true, verifiedAs: true } },
      location: { select: { slug: true, name: true } },
      media: { where: { kind: { in: CLIP_KINDS }, status: "READY" }, orderBy: { createdAt: "asc" }, take: 1, select: { id: true, kind: true, mimeType: true, width: true, height: true, durationSeconds: true, altText: true, faceBlurApplied: true, edits: true } },
      _count: { select: { votes: { where: { kind: "LIKE" } }, thread: { where: { removedAt: null } }, claims: true } },
    },
  });
  const shown = rows.slice(0, take);
  const ids = shown.map((row) => row.id);
  const [reposts, marks, saves] = await Promise.all([
    ids.length ? db.vote.groupBy({ by: ["postId"], where: { kind: "REPOST", postId: { in: ids } }, _count: { _all: true } }) : [],
    request.viewerId && ids.length ? db.vote.findMany({ where: { userId: request.viewerId, kind: { in: ["LIKE", "REPOST"] }, postId: { in: ids } }, select: { postId: true, kind: true } }) : [],
    request.viewerId && ids.length ? db.save.findMany({ where: { userId: request.viewerId, postId: { in: ids } }, select: { postId: true } }) : [],
  ]);
  const saved = new Set(saves.map((save) => save.postId));
  const reposted = new Map(reposts.map((group) => [group.postId, group._count._all]));
  const marked = (kind: "LIKE" | "REPOST", id: string) => marks.some((mark) => mark.kind === kind && mark.postId === id);
  return {
    clips: shown.map((row) => ({
      id: row.id,
      caption: row.body,
      language: row.language,
      createdAt: row.createdAt.toISOString(),
      sensitive: row.sensitive,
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
      answering: row.quoted
        ? {
            id: row.quoteOf?.id ?? null,
            authorId: row.quoteOf?.author.id ?? null,
            by: row.quoteOf ? row.quoteOf.author.displayName || (row.quoteOf.author.username ? `@${row.quoteOf.author.username}` : "a reporter") : "",
            clip: row.quoteOf?.clip ?? false,
            gone: !row.quoteOf ? "deleted" : row.quoteOf.removedAt ? "taken down" : null,
          }
        : null,
    })),
    next: rows.length > take ? shown[shown.length - 1].id : null,
  };
}

/**
 * A clip watched (two seconds or more on the screen: the feed asks once a clip a page, components/clip-feed.tsx), or
 * a post opened (two seconds on its page, components/count-view.tsx; since 17 October 2026, for its author's Insights,
 * lib/insights.ts): one more on its count. Only the number is kept, never who; its author's own looking is not counted;
 * a post taken down (or gone) counts nothing. Someone signed in is held to the brake on views (lib/limits.ts). Returns
 * the count as it is now, or null.
 */
export async function countView(postId: string, viewerId?: string | null): Promise<number | null> {
  if (viewerId) brake("view", viewerId);
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, removedAt: true, views: true } });
  if (!post || post.removedAt) return null;
  if (viewerId && post.authorId === viewerId) return post.views;
  return (await db.post.update({ where: { id: postId }, data: { views: { increment: 1 } }, select: { views: true } })).views;
}
