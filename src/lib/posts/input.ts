// What a post may be: checked the same way whether it comes from the composer or from anywhere else.
import { z } from "zod";

import { EVIDENCE_TYPES } from "@/lib/claims/status";
import { eventInput } from "@/lib/posts/event-rules";
import { LOCAL, isGenre } from "@/lib/clips/genres";
import { pollInput } from "@/lib/posts/poll-rules";
import { APPEALS } from "@/lib/posts/appeal-words";

/** What a post of its own can be. */
export const POST_TYPES = ["REPORT", "FOOTAGE", "LOCAL_ISSUE"] as const;
export type PostType = (typeof POST_TYPES)[number];
/**
 * What a reply is kept as: the database's name for "part of the discussion", which nobody chooses. It was once also a
 * kind of post, the Debate section's. That section is closed (the owner's decision, 8 October 2026): no new post can
 * be one, and the few made while it was open are still there to read.
 */
export const REPLY_TYPE = "DEBATE";

/** How many parts may follow a post, written with it as a thread. */
export const THREAD_PARTS_MAX = 9;
export const LIMITS = { clipCaption: 300, headline: 160, body: 20_000, claims: 30, evidencePerClaim: 12, media: 10, links: 10, note: 1000, title: 200, altText: 500 } as const;

const webAddress = z
  .string()
  .trim()
  .max(2000)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }, "Enter a full web address, starting with http:// or https://.");

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || undefined);

/** One piece of evidence: exactly one of a link, an uploaded file, or a post on WePeep. */
export const evidenceInput = z
  .object({
    type: z.enum(EVIDENCE_TYPES),
    url: webAddress.optional(),
    mediaId: z.string().min(1).max(64).optional(),
    linkedPostId: z.string().min(1).max(64).optional(),
    title: optionalText(LIMITS.title),
    note: optionalText(LIMITS.note),
  })
  .refine((evidence) => [evidence.url, evidence.mediaId, evidence.linkedPostId].filter(Boolean).length === 1, "Evidence is a link, an uploaded file, or a post here: exactly one of them.");
export type EvidenceInput = z.infer<typeof evidenceInput>;

/** A sentence of the body marked as a claim, by where it sits. */
export const claimInput = z.object({
  start: z.number().int().min(0),
  end: z.number().int().min(1),
  evidence: z.array(evidenceInput).max(LIMITS.evidencePerClaim).default([]),
});

/** A reply that challenges one claim of the post it answers, with evidence against it. */
export const challengeInput = z.object({
  claimId: z.string().min(1).max(64),
  explanation: z.string().trim().min(1, "Say what the evidence shows and why that contradicts the claim.").max(LIMITS.note),
  evidence: z.array(evidenceInput).min(1, "A challenge needs at least one piece of counter-evidence.").max(LIMITS.evidencePerClaim),
});

export const postInput = z
  .object({
    type: z.enum([...POST_TYPES, REPLY_TYPE]),
    headline: optionalText(LIMITS.headline),
    body: z.string().trim().min(1, "Write something first.").max(LIMITS.body),
    /** A comment written with no connection and sent later: when it was written (lib/posts/create.ts). */
    writtenAt: z.iso.datetime().optional(),
    /** When it happened, as the reporter says. */
    eventAt: z.coerce.date().optional(),
    /** A town, city or neighbourhood: the level a report is tagged to by default. */
    place: optionalText(80),
    /** An exact position: stored only when the reporter chose to share it for this post. */
    precise: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).optional(),
    parentId: z.string().min(1).max(64).optional(),
    challenge: challengeInput.optional(),
    mediaIds: z.array(z.string().min(1).max(64)).max(LIMITS.media).default([]),
    /** A clip: one picture or one short video, and a line about it (lib/clips/index.ts). */
    clip: z.boolean().optional(),
    /** A clip's genre (lib/clips/genres.ts), as its reporter chose: the feed of the clips it is in. Never Local (that is its place). */
    genre: z
      .string()
      .max(32)
      .refine((genre) => isGenre(genre) && genre !== LOCAL, "Choose one of the genres.")
      .optional(),
    links: z.array(z.object({ url: webAddress, title: optionalText(LIMITS.title) })).max(LIMITS.links).default([]),
    claims: z.array(claimInput).max(LIMITS.claims).default([]),
    /** A question with two to four answers (lib/posts/polls.ts). */
    poll: pollInput.optional(),
    /** The post this one quotes, shown inside it. */
    quoteOfId: z.string().min(1).max(64).optional(),
    /** It shows injury, violence or death: its pictures and videos are covered until the reader chooses to see them. */
    sensitive: z.boolean().optional(),
    /** Its pictures or videos were made or changed with AI, as its author says (lib/posts/credibility.ts). */
    aiMade: z.boolean().optional(),
    /** Reporting, analysis or opinion, as its author says (lib/posts/status.ts). Firsthand when not said. */
    stance: z.enum(["FIRSTHAND", "ANALYSIS", "OPINION"]).optional(),
    /** The event it is a report of (lib/events): it joins its page. */
    incidentId: z.string().min(1).max(64).optional(),
    /** "What's happening?": a question to the people near a place (/ask), not a report. */
    asking: z.boolean().optional(),
    /** An appeal: a lost or found pet, or (an official account's) a missing person (lib/posts/appeals.ts). */
    appeal: z.enum(APPEALS).optional(),
    /** The rest of a thread written before it is posted: each a part after the post (lib/posts/create.ts). */
    parts: z.array(z.string().trim().min(1, "A part of the thread is empty.").max(LIMITS.body)).max(THREAD_PARTS_MAX).optional(),
    /** The community it is posted in (lib/social/communities.ts): its author is a member. */
    communityId: z.string().min(1).max(64).optional(),
    /** Posted anonymously (lib/posts/anonymous.ts); not said: as the author's Settings say. */
    anonymous: z.boolean().optional(),
    /** Its place shown only this many minutes after it is posted ("Location delay"); not said: as Settings say. */
    placeDelay: z.union([z.literal(0), z.literal(30), z.literal(60), z.literal(180)]).optional(),
    /**
     * How each of its files was made, by file: recorded with the app's camera or chosen from the phone, and how far
     * from the post's place it was recorded, in metres, worked out on the phone (the position itself is never sent).
     */
    capture: z
      .record(z.string().min(1).max(64), z.object({ inApp: z.boolean(), distance: z.number().int().min(0).max(200_000).nullable().optional(), at: z.iso.datetime().optional(), sha256: z.string().regex(/^[0-9a-f]{64}$/).optional(), heading: z.number().int().min(0).max(359).optional() }))
      .optional(),
    /** An event it announces: when, until when, where (lib/posts/events.ts). */
    event: eventInput.optional(),
  })
  .superRefine((post, context) => {
    const problem = (path: string, message: string) => context.addIssue({ code: "custom", path: [path], message });
    if (!post.parentId) {
      if (post.type === REPLY_TYPE) problem("type", "Choose what you are posting: a report, footage or a local issue.");
      if ((post.type === "REPORT" || post.type === "LOCAL_ISSUE") && !post.headline) problem("headline", "Give it a headline.");
      if (post.type === "LOCAL_ISSUE" && !post.place) problem("place", "Say which town, city or neighbourhood this is about.");
      if (post.type === "FOOTAGE" && post.mediaIds.length === 0) problem("mediaIds", "Add the photo, the video or the sound recording.");
    } else if (post.type !== REPLY_TYPE) {
      problem("type", "A reply is part of the discussion.");
    }
    if (post.clip) {
      if (post.parentId) problem("clip", "A clip is a post of its own, not a reply.");
      if (post.mediaIds.length !== 1) problem("mediaIds", "A clip is one picture or one video.");
      if (post.body.length > LIMITS.clipCaption) problem("body", `Keep what a clip says to ${LIMITS.clipCaption} characters.`);
    }
    if (post.challenge && !post.parentId) problem("challenge", "A challenge is a reply to the post whose claim it challenges.");
    if (post.poll && (post.parentId || post.clip)) problem("poll", "A poll is asked in a post of your own.");
    if (post.parts?.length) {
      if (post.parentId) problem("parts", "A thread starts with a post of its own.");
      const said = [post.body.trim(), ...post.parts];
      if (new Set(said).size < said.length) problem("parts", "Two parts of the thread say the same thing.");
    }
    // (a clip may quote: that is a clip made to answer a post, "Respond with footage")
    if (post.quoteOfId && post.parentId) problem("quoteOfId", "A quote is a post of your own.");
    if (post.event && (post.parentId || post.clip)) problem("event", "An event is announced in a post of your own.");
    if (post.eventAt && post.eventAt.getTime() > Date.now() + 5 * 60 * 1000) problem("eventAt", "That time is in the future.");
    // claims: inside the body, not empty, not overlapping
    const spans = [...post.claims].sort((a, b) => a.start - b.start);
    spans.forEach((claim, index) => {
      if (claim.end <= claim.start || claim.end > post.body.length || !post.body.slice(claim.start, claim.end).trim()) {
        problem("claims", "A marked claim is not part of the text.");
      } else if (index > 0 && claim.start < spans[index - 1].end) {
        problem("claims", "Two marked claims overlap.");
      }
    });
  });
