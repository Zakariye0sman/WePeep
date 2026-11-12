// Posting anonymously (the owner's spec, 29 October 2026: "Anonymous posting and source protection"; the reporter type
// "Anonymous Source"). An anonymous post shows "Anonymous source" where its author's name, picture and profile would be,
// everywhere it is shown: cards, its page, the clips, comments, the map, an event's page, the verified card, the source
// chain; it is left off their profile and out of their public record; and the notifications it sends (a reply, a quote,
// a mention) do not say who. A reporter's own additions to an anonymous thread are anonymous too.
//
// It hides who they are from the public, not from WePeep: the account is kept with the post, its moderators can see
// it, and the law can require it. The composer and the Privacy Policy say so plainly.
//
// Nothing here reads a database. What reads posts to show them passes its results through hideWhoAndWhere (feeds,
// a post's page, clips, comments, an event's page, search): for anyone but the author, an anonymous post's author (and
// its authorId) become nobody in particular, and a post whose place is still delayed has no place, at any depth (a
// quoted post, a thread's parts). The pages that show an author call shownAuthor besides. components/posts/post-card.tsx
// passes every list through it once more, as nothing else stops a new query that forgets.
//
// Nothing anyone does may turn on who wrote an anonymous post, or it can be asked: mute a suspect and see whether a post
// goes, block them and see whether a quote is refused. So an anonymous post is never left out for its author's sake
// (lib/moderation/mutes.ts), and neither a block nor a follow between its author and a reader changes what it allows:
// a reply, a quote, a poll, an event (e2e/security-probe.mjs tries each from outside).

import { exactShown, widened, type SpotFields } from "@/lib/places/shown-spot";

export const ANONYMOUS_NAME = "Anonymous source";

/**
 * The place's delay (the spec: "Location delay"): how long after a post is made the place it was made in is shown
 * (Settings, Safety; the composer). Until then it is said nowhere, and the post is off the map and out of Nearby.
 */
export const PLACE_DELAYS = [0, 30, 60, 180] as const;
export type PlaceDelay = (typeof PLACE_DELAYS)[number];
export const PLACE_DELAY_WORDS: Record<PlaceDelay, string> = { 0: "At once", 30: "30 minutes later", 60: "An hour later", 180: "3 hours later" };
export const asPlaceDelay = (minutes: number | null | undefined): PlaceDelay => ((PLACE_DELAYS as readonly number[]).includes(minutes ?? 0) ? (minutes as PlaceDelay) : 0);

/** Who an anonymous post is by, as everyone else is shown: nobody in particular (no id, name, picture or profile). */
export const ANONYMOUS_AUTHOR = { id: "", username: null, displayName: ANONYMOUS_NAME, avatarId: null, verifiedAs: null, officialAs: null } as const;

type Author = { id?: string; username: string | null; displayName: string | null; avatarId?: string | null; verifiedAs?: string | null; officialAs?: string | null };

/** A post's place is still held back (Settings, Safety: the place's delay). */
export const placeHeld = (post: { placeShownAt?: Date | null }, now = new Date()): boolean => Boolean(post.placeShownAt && post.placeShownAt > now);

/** Posts whose place may be shown now (for the map, Nearby and a place's own page). */
export const placeShown = (now = new Date()) => ({ OR: [{ placeShownAt: null }, { placeShownAt: { lte: now } }] });

const NOBODY = { ...ANONYMOUS_AUTHOR, verifiedAs: null, officialAs: null, reporterType: null, coverId: null, bio: null, website: null, allowCopies: false };

/**
 * A result as `viewerId` may see it: every anonymous post in it (one with `anonymous: true` and an author) by someone
 * else shows nobody in particular, and every post whose place is still held back has none. A copy; what was read is
 * left as it was. The author sees their own posts as they are.
 */
export function hideWhoAndWhere<T>(result: T, viewerId: string | null | undefined, now = new Date()): T {
  // (`hide`: the authors of the anonymous posts this value is inside: anyone in it who is one of them, the evidence they
  // added to their own claims for one, is nobody in particular too)
  const walk = (value: unknown, hide: ReadonlySet<string>): unknown => {
    if (Array.isArray(value)) return value.map((item) => walk(item, hide));
    if (!value || typeof value !== "object" || value instanceof Date || ArrayBuffer.isView(value)) return value;
    const record = value as Record<string, unknown>;
    const authorId = typeof record.authorId === "string" ? record.authorId : record.author && typeof record.author === "object" ? (record.author as { id?: unknown }).id : undefined;
    const theirs = Boolean(viewerId) && authorId === viewerId;
    const masked = record.anonymous === true && !theirs;
    const inner = masked && typeof authorId === "string" && authorId ? new Set([...hide, authorId]) : hide;
    const copy: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(record)) copy[key] = walk(item, inner);
    if (masked) {
      if (copy.author && typeof copy.author === "object") copy.author = { ...(copy.author as object), ...pick(copy.author as object, NOBODY) };
      if ("authorId" in copy) copy.authorId = "";
      // (never an exact spot: none is kept for an anonymous post, lib/posts/create.ts, and one kept before that is not shown)
      for (const key of ["preciseLatitude", "preciseLongitude", "preciseLabel"]) if (key in copy) copy[key] = null;
      if ("preciseLocationOptIn" in copy) copy.preciseLocationOptIn = false;
    }
    if (inner.size) {
      if (typeof copy.id === "string" && inner.has(copy.id) && PERSON_KEYS.some((key) => key in copy)) Object.assign(copy, pick(copy, NOBODY));
      for (const key of PERSON_ID_KEYS) if (typeof copy[key] === "string" && inner.has(copy[key] as string)) copy[key] = "";
    }
    // (a spot shared exactly is shown so only once checked and not widened, lib/places/protect.ts: to anyone else it is the
    // middle of the 500-metre square it is in, without its words)
    if (!theirs && copy.preciseLocationOptIn === true && typeof copy.preciseLatitude === "number" && typeof copy.preciseLongitude === "number" && !exactShown(copy as SpotFields)) {
      const wide = widened({ latitude: copy.preciseLatitude, longitude: copy.preciseLongitude });
      copy.preciseLatitude = wide.latitude;
      copy.preciseLongitude = wide.longitude;
      if ("preciseLabel" in copy) copy.preciseLabel = null;
    }
    if (copy.placeShownAt instanceof Date && copy.placeShownAt > now && !theirs) {
      // (its event and its community too: an event's page says where it is, and a local community's name)
      for (const key of ["location", "locationId", "preciseLatitude", "preciseLongitude", "preciseLabel", "incident", "incidentId", "community", "communityId"]) if (key in copy) copy[key] = null;
      if ("preciseLocationOptIn" in copy) copy.preciseLocationOptIn = false;
    }
    return copy;
  };
  return walk(result, new Set()) as T;
}

/** What makes an object a person (to be made nobody in particular), and the fields that hold a person's id. */
const PERSON_KEYS = ["username", "displayName", "avatarId"];
const PERSON_ID_KEYS = ["authorId", "submittedById", "userId", "raisedById", "verifierId", "requesterId"];

/** The fields of `nobody` that `author` has (an author read with fewer fields keeps its shape). */
function pick(author: object, nobody: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.keys(author).filter((key) => key in nobody).map((key) => [key, nobody[key]]));
}

/** The author as shown: the real one, or, for an anonymous post, nobody in particular. */
export function shownAuthor<T extends Author>(post: { anonymous?: boolean | null; author: T }): T | typeof ANONYMOUS_AUTHOR {
  return post.anonymous ? ANONYMOUS_AUTHOR : post.author;
}

/** A name for the author as shown: "Anonymous source", the display name, or @username. */
export function shownName(post: { anonymous?: boolean | null; author: { username: string | null; displayName: string | null } }, fallback = "A reporter"): string {
  if (post.anonymous) return ANONYMOUS_NAME;
  return post.author.displayName || (post.author.username ? `@${post.author.username}` : fallback);
}
