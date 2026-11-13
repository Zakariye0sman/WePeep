// The outbox: reports written with no connection, kept on the device until they can be sent.
//
// A reporter in the field often has no signal. What they write, and the files they choose, must not be lost, and must
// be published once and only once when the connection returns. Each waiting post carries an identifier made on the
// device (`id`), which the site records with the post: if the post reached the site but the answer never reached the
// device, sending it again gives back the same post, not a second one.
//
// Two kinds of item:
//   - "post": finished in the editor (claims marked, faces blurred or not, as the reporter chose). Sent by itself.
//   - "draft": written on the "You're offline" page, where there is no editor; kept from the camera; or kept by the
//     editor as a new post is written (`editor`, with all of it in `post`). Never sent by itself: the reporter opens it
//     in the editor (or the camera), and publishes it there.
//
// This file is the part with no browser in it (what an item is, when to try again), so it can be tested. The storage
// is store.ts (IndexedDB), the sending is send.ts. public/offline.html writes drafts into the same store with a few
// lines of its own, since it can load nothing: the names below are repeated there (and a test checks they match).
import type { ClipAnswer } from "@/lib/clips/rules";

export const OUTBOX_DB = "wepeop-outbox";
export const OUTBOX_VERSION = 1;
export const OUTBOX_STORE = "items";
/** Where the signed-in person's id is kept for the offline page, which cannot ask the site who is signed in. */
export const OUTBOX_OWNER_KEY = "wepeop.viewer";
/** A published item's line ("Published: see it") is kept this long, then forgotten. It holds no files. */
export const SENT_KEPT_MS = 3 * 24 * 60 * 60 * 1000;

export type OutboxArea = { x: number; y: number; width: number; height: number };

export type OutboxFile = {
  key: string;
  blob: Blob;
  name: string;
  /** A photo whose faces were blurred on this device before it was kept: what is kept is the blurred photo. */
  blurred: boolean;
  /** The areas of a video the site is to blur before it is shown. */
  blurAreas?: OutboxArea[];
  /** A description of the picture or the video, for people who cannot see it. */
  altText?: string;
  /** An edited picture: what was done ("text", "drawing", "filter"), which the site records and the post says. */
  edits?: string[];
  /** A draft's edited picture, to edit again: the picture before the edits, and the edits. Never sent. */
  editBase?: Blob;
  editLayers?: unknown;
  /** A video to trim or take the sound off: what the site is to do before it is shown (lib/media/video-edits.ts). The
   *  video is kept whole on the device, so the trim can be changed until it is sent. */
  videoEdits?: { trim: { start: number; end: number } | null; mute: boolean };
  /** Words on a video: captions and labels, from a moment for a while (lib/media/video-words.ts). */
  words?: { at: number; until: number; text: string; top: boolean }[];
  /** The camera's later takes, joined to this one into one video on the server (lib/media/join-takes.ts), and how
   *  long each take is (this one first), in seconds. */
  takes?: Blob[];
  takeSeconds?: number[];
  /** Recorded with the app's camera (not chosen from the phone), and how far from the post's place, in metres, as the
   *  phone worked it out (null: not asked, or not known). The position itself is never kept (lib/posts/capture.ts). */
  capture?: { inApp: boolean; distance: number | null; at?: string; sha256?: string; heading?: number };
  /** A try at sending it has begun. Before another, the site is asked whether the first arrived (send.ts). */
  tried?: boolean;
  /** Once the site has the file: its id there, and whether it is ready to be published. */
  uploadedId?: string;
  ready?: boolean;
};

/** A post as the site takes it (lib/posts/input.ts), without the files still on the device. */
export type OutboxPost = { headline?: string; body: string; place?: string; parentId?: string; challenge?: { claimId: string }; mediaIds: string[]; [field: string]: unknown };

export type OutboxItem = {
  /** Made on the device; the site records it with the post, so a post is never published twice. */
  id: string;
  /** Who wrote it (their id on the site); null when the device did not know. Only that person's session sends it. */
  owner: string | null;
  kind: "post" | "draft";
  createdAt: number;
  post: OutboxPost | null;
  /** A draft: written on the offline page, or kept from the camera (`clip`: opened again in the camera). */
  draft: { headline: string; body: string; place: string; clip?: boolean; editor?: boolean; media?: { id: string; name: string; kind: string; altText?: string | null }[]; answering?: ClipAnswer; genre?: string } | null;
  files: OutboxFile[];
  state: "waiting" | "needs-you" | "sent";
  /** Why it needs the person, in a sentence they can act on. */
  problem: string | null;
  attempts: number;
  nextTryAt: number;
  /** Once published: where, a title to show, and when. */
  postUrl: string | null;
  title: string | null;
  sentAt: number | null;
};

const ID = /^[A-Za-z0-9_-]{16,64}$/;
/** Whether this can be a post's identifier from a device: long enough not to be guessed or to collide. */
export const clientIdOk = (value: unknown): value is string => typeof value === "string" && ID.test(value);

export function newClientId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * How long to wait before trying again after a failed attempt: half a minute, doubling, to a quarter of an hour.
 * (The connection coming back, or the app being opened, starts a try at once whatever this says.)
 */
export function retryDelay(attempts: number): number {
  return Math.min(15 * 60_000, 30_000 * 2 ** Math.max(0, Math.min(attempts, 10)));
}

/** A line to know an item by: its headline, or the start of what it says. */
export function titleOf(item: Pick<OutboxItem, "post" | "draft" | "title">): string {
  const headline = (item.post?.headline ?? item.draft?.headline ?? "").trim();
  if (headline) return headline;
  const body = (item.post?.body ?? item.draft?.body ?? "").replace(/\s+/g, " ").trim();
  if (body) return body.length > 80 ? `${body.slice(0, 77).trimEnd()}...` : body;
  return item.title ?? "A report";
}

/** Whether this item is this person's to see and send: their own, or one the device could not put a name to. */
export const mine = (item: Pick<OutboxItem, "owner">, viewerId: string | null): boolean => item.owner === null || (viewerId !== null && item.owner === viewerId);

/** What this person has on the device: posts waiting to go, drafts to finish, posts that need them. */
export function countsFor(items: OutboxItem[], viewerId: string | null): { waiting: number; drafts: number; needsYou: number } {
  const own = items.filter((item) => mine(item, viewerId));
  return {
    waiting: own.filter((item) => item.kind === "post" && item.state === "waiting").length,
    // (what the editor keeps as a post is written is not called for: it is offered when the editor is opened again)
    drafts: own.filter((item) => item.kind === "draft" && item.state !== "sent" && !item.draft?.editor).length,
    needsYou: own.filter((item) => item.kind === "post" && item.state === "needs-you").length,
  };
}

/** The posts to try now: this person's (never an unnamed one, and never a draft), waiting, and due. */
export function dueNow(items: OutboxItem[], viewerId: string, now: number): OutboxItem[] {
  return items
    .filter((item) => item.kind === "post" && item.state === "waiting" && item.owner === viewerId && item.post !== null && item.nextTryAt <= now)
    .sort((a, b) => a.createdAt - b.createdAt);
}

/** Published items whose line has been kept long enough. */
export const forgettable = (items: OutboxItem[], now: number): OutboxItem[] => items.filter((item) => item.state === "sent" && (item.sentAt ?? 0) + SENT_KEPT_MS < now);

/** Where an item is opened in the editor (a reply goes back to the post it answers). */
export function editHref(item: Pick<OutboxItem, "id" | "post"> & { draft?: OutboxItem["draft"] }): string {
  if (item.draft?.clip) return `/capture?draft=${encodeURIComponent(item.id)}`;   // (kept from the camera: finished there)
  const parent = item.post?.parentId;
  const challenge = item.post?.challenge?.claimId;
  const query = parent ? `replyTo=${encodeURIComponent(parent)}${challenge ? `&challenge=${encodeURIComponent(challenge)}` : ""}&` : "";
  return `/new?${query}draft=${encodeURIComponent(item.id)}`;
}

/** The sentence under a notice: what is on this device, in words. Null when there is nothing to say. */
export function noticeFor(counts: { waiting: number; drafts: number; needsYou: number }, signedIn: boolean, online = false): string | null {
  const parts: string[] = [];
  const reports = (count: number) => (count === 1 ? "1 report" : `${count} reports`);
  if (counts.waiting && signedIn && online) parts.push(`${reports(counts.waiting)} ${counts.waiting === 1 ? "is" : "are"} being published`);
  else if (counts.waiting) parts.push(`${reports(counts.waiting)} saved on this device ${signedIn ? "will be published when you are back online" : "can be published once you sign in"}`);
  if (counts.needsYou) parts.push(`${reports(counts.needsYou)} could not be published and ${counts.needsYou === 1 ? "needs" : "need"} you`);
  if (counts.drafts) parts.push(`${reports(counts.drafts)} written offline ${counts.drafts === 1 ? "is" : "are"} waiting for you to finish`);
  if (!parts.length) return null;
  const sentence = parts.join("; ");
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`;
}
