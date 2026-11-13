// Publishing a post: a report, footage, a local issue, or a reply (which may challenge one claim).
//
// Everything is written in one transaction, so a post is never half there. Afterwards each claim gets its badge, the
// post gets its visibility, and a fact-check is queued for every claim whose evidence changed.
import { usPlaceByLabel } from "@/lib/places/us-places";
import { Prisma } from "@/generated/prisma/client";
import { claimChanged } from "@/lib/claims/changed";
import { PAUSED_SAY } from "@/lib/accounts/pause";
import { whyNotAppeal } from "@/lib/posts/appeals";
import { placeHeld } from "@/lib/posts/anonymous";
import { secondsToWait, waitWords } from "@/lib/posts/slow-mode";
import { CLIP_MAX_SECONDS } from "@/lib/clips/rules";
import { GENRES, genreSlug } from "@/lib/clips/genres";
import { EVENT_REMINDER_JOB, REMIND_BEFORE_MS } from "@/lib/posts/events";
import { NEARBY_JOB } from "@/lib/notifications/nearby";
import { SEARCH_JOB, anySavedSearch } from "@/lib/search/saved";
import { FOLLOWED_JOB, anyBellFor } from "@/lib/notifications/followed";
import { refreshPostScore } from "@/lib/claims/refresh";
import { creditOriginals, NEAR_COPY_JOB } from "@/lib/media/originals";
import { db } from "@/lib/db";
import { RULES, allowed, limitFor } from "@/lib/moderation/limits";
import { closesAfter } from "@/lib/posts/poll-rules";
import { enqueue } from "@/lib/jobs/queue";
import { queueLanguage } from "@/lib/posts/translation";
import { queueCaptions } from "@/lib/media/auto-captions";
import { notify, notifyMentions } from "@/lib/notifications";
import { REPLY_TYPE, postInput, type EvidenceInput } from "@/lib/posts/input";
import { whyNotReply } from "@/lib/posts/replies";
import { holdFor } from "@/lib/safety/comments";
import { postedAlready } from "@/lib/moderation/spam";
import { sourceForReporter, sourceForUrl } from "@/lib/claims/sources";
import { slugify } from "@/lib/site/text";
import { queueSpotName } from "@/lib/places/spot";
import { queueSpotCheck } from "@/lib/places/protect";
import { recountThread } from "@/lib/posts/threads";

type Tx = Prisma.TransactionClient;

/** Posts and replies one person may publish in an hour: a brake on flooding, far above what a person writes. */
export const POSTS_PER_HOUR = 60;

/** A sentence the person can act on (shown next to the form). */
export class PostError extends Error {
  constructor(
    message: string,
    public readonly field?: string,
  ) {
    super(message);
  }
}

/** Where a piece of evidence comes from, and that the person may attach it. */
async function resolveEvidence(tx: Tx, evidence: EvidenceInput, authorId: string, uploaderId: string) {
  if (evidence.url) {
    return { url: evidence.url, mediaId: null, linkedPostId: null, sourceId: await sourceForUrl(tx, evidence.url, evidence.type) };
  }
  if (evidence.mediaId) {
    const media = await tx.mediaAsset.findUnique({ where: { id: evidence.mediaId }, select: { uploaderId: true, status: true } });
    if (!media || media.uploaderId !== uploaderId || media.status !== "READY") throw new PostError("An attached file is not available. Upload it again.", "claims");
    return { url: null, mediaId: evidence.mediaId, linkedPostId: null, sourceId: await sourceForReporter(tx, authorId) };
  }
  const linked = await tx.post.findUnique({ where: { id: evidence.linkedPostId! }, select: { authorId: true, removedAt: true } });
  if (!linked || linked.removedAt) throw new PostError("A post cited as evidence could not be found.", "claims");
  return { url: null, mediaId: null, linkedPostId: evidence.linkedPostId!, sourceId: await sourceForReporter(tx, linked.authorId) };
}

/** The place a post is tagged to: found by its name, or made the first time someone reports from there. */
/** A genre's Topic row (lib/clips/genres.ts; lib/accounts/interests.ts keeps the watchers' choices in the same rows). */
async function genreTopic(tx: Tx, id: string): Promise<string | null> {
  const genre = GENRES.find((one) => one.id === id);
  if (!genre) return null;
  return (await tx.topic.upsert({ where: { slug: genreSlug(genre.id) }, update: {}, create: { slug: genreSlug(genre.id), name: genre.label }, select: { id: true } })).id;
}

async function placeFor(tx: Tx, name: string): Promise<string> {
  const slug = slugify(name);
  if (!slug) throw new PostError("That place name could not be used.", "place");
  // (one of the country's cities or towns, chosen as the place autofill writes it, "St. Paul, MN": on the map at once,
  // at the Census Bureau's point for it, with nothing to look up: lib/places/us-places.ts)
  const census = usPlaceByLabel(name.trim());
  const where = census ? { latitude: census.latitude, longitude: census.longitude, geocodedAt: new Date() } : {};
  const place = await tx.location.upsert({ where: { slug }, update: {}, create: { slug, name: name.trim(), ...where }, select: { id: true } });
  return place.id;
}

/**
 * `clientId`: an identifier the person's device made for this post (lib/outbox). A device with a poor connection can
 * send a post, never hear that it arrived, and send it again: the second time, the post already published is given
 * back and nothing new is made. `team`: a member of an outlet's team is posting as it (lib/accounts/teams.ts, which checks
 * that they may): the files are that member's, and the post is never anonymous.
 */
export async function createPost(authorId: string, raw: unknown, options: { clientId?: string; team?: { uploadedBy: string } } = {}): Promise<{ id: string; rootId: string; waiting?: boolean }> {
  const clientId = options.clientId ?? null;
  const uploaderId = options.team?.uploadedBy ?? authorId;
  const alreadyPublished = async () => {
    const post = clientId ? await db.post.findUnique({ where: { authorId_clientId: { authorId, clientId } }, select: { id: true, rootId: true } }) : null;
    return post ? { id: post.id, rootId: post.rootId ?? post.id } : null;
  };
  // (asked first: its files now belong to that post, so checking them again would wrongly refuse it)
  const before = await alreadyPublished();
  if (before) return before;

  const parsed = postInput.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new PostError(issue?.message ?? "That post could not be saved.", issue?.path[0] ? String(issue.path[0]) : undefined);
  }
  const input = parsed.data;
  // Brakes on flooding and on automated posting (lib/moderation/limits.ts, lib/moderation/spam.ts): not in a burst, not past the hour's
  // allowance (a third of it for an account made today), and not the same words over and over.
  if (!allowed("postBurst", authorId)) throw new PostError(RULES.postBurst.say);
  const [lastHour, author] = await Promise.all([
    db.post.count({ where: { authorId, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } } }),
    db.user.findUnique({ where: { id: authorId }, select: { createdAt: true, anonymousByDefault: true, placeDelayMinutes: true, teen: true, pausedAt: true, officialAs: true } }),
  ]);
  // (a paused account posts nothing until it comes back: lib/accounts/pause.ts)
  if (author?.pausedAt) throw new PostError(PAUSED_SAY);
  if (lastHour >= limitFor(POSTS_PER_HOUR, author?.createdAt)) throw new PostError("You have posted a lot in the last hour. Please try again a little later.");
  if (await postedAlready(authorId, { headline: input.headline, body: input.body, files: input.mediaIds.length })) throw new PostError("You have just posted this, more than once. Say it once.", "body");

  const created = await db
    .$transaction(async (tx) => {
    let rootId: string | null = null;
    let challengedClaimId: string | null = null;
    let parentAuthorId: string | null = null;
    let challenged: { authorId: string; text: string } | null = null;
    let rootAuthorId: string | null = null;
    let rootAnonymous = false;
    // ("Respond with footage": a post with footage quoting another joins that one's event, as one more angle)
    let respondsInEvent: string | null = null;
    // (a reporter's own additions to their anonymous thread are anonymous too: lib/posts/anonymous.ts)
    let anonymous = input.parentId || options.team ? false : input.anonymous ?? Boolean(author?.anonymousByDefault);
    // (an appeal: a pet from anyone, a missing person from an official account and never anonymously: lib/posts/appeals.ts)
    const noAppeal = whyNotAppeal(input.appeal, author, { parentId: input.parentId, anonymous });
    if (noAppeal) throw new PostError(noAppeal, "appeal");
    if (input.parentId) {
      const parent = await tx.post.findUnique({ where: { id: input.parentId }, select: { id: true, rootId: true, removedAt: true, authorId: true, anonymous: true, slowSeconds: true, root: { select: { authorId: true, anonymous: true, slowSeconds: true } } } });
      if (!parent || parent.removedAt) throw new PostError("The post you are replying to is no longer there.", "parentId");
      rootId = parent.rootId ?? parent.id;
      parentAuthorId = parent.authorId;
      rootAuthorId = parent.root?.authorId ?? parent.authorId;
      rootAnonymous = Boolean(parent.root?.anonymous ?? parent.anonymous);
      anonymous = rootAuthorId === authorId && rootAnonymous;
      // (who may reply is the choice of whoever started the thread; a challenge with evidence is never shut out by it)
      const shut = await whyNotReply({ replierId: authorId, parentAuthorId: parent.authorId, rootAuthorId: parent.root?.authorId ?? parent.authorId, challenge: Boolean(input.challenge), anonymous: Boolean(parent.root?.anonymous ?? parent.anonymous) });
      if (shut) throw new PostError(shut, "parentId");
      // (slow mode on this discussion: its reporter is not slowed, nor a challenge with evidence; lib/posts/slow-mode.ts)
      const slow = parent.root?.slowSeconds ?? parent.slowSeconds;
      if (slow && rootAuthorId !== authorId && !input.challenge) {
        const last = await tx.post.findFirst({ where: { rootId, authorId }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
        const wait = secondsToWait(slow, last?.createdAt ?? null, new Date());
        if (wait) throw new PostError(`This discussion is in slow mode, to give everyone a moment. You can comment again in ${waitWords(wait)}.`, "parentId");
      }
      if (input.challenge) {
        // a claim of the post being answered, or of the post that started the thread
        const claim = await tx.claim.findUnique({ where: { id: input.challenge.claimId }, select: { id: true, postId: true, text: true, post: { select: { authorId: true } } } });
        if (!claim || (claim.postId !== parent.id && claim.postId !== rootId)) throw new PostError("That claim is not part of this discussion.", "challenge");
        challengedClaimId = claim.id;
        challenged = { authorId: claim.post.authorId, text: claim.text };
      }
    }

    let quotedAuthorId: string | null = null;
    if (input.quoteOfId) {
      const quoted = await tx.post.findUnique({ where: { id: input.quoteOfId }, select: { authorId: true, removedAt: true, parentId: true, anonymous: true, incidentId: true, placeShownAt: true, author: { select: { username: true, footageFrom: true } } } });
      if (!quoted || quoted.removedAt || quoted.parentId) throw new PostError("The post you are quoting is no longer there.", "quoteOfId");
      // (not for an anonymous post: a refusal would say who wrote it, lib/posts/anonymous.ts)
      const blocked = quoted.anonymous ? 0 : await tx.block.count({ where: { OR: [{ blockerId: authorId, blockedId: quoted.authorId }, { blockerId: quoted.authorId, blockedId: authorId }] } });
      if (blocked) throw new PostError("That post cannot be quoted.", "quoteOfId");
      quotedAuthorId = quoted.authorId;
      // (footage in response: as its reporter allows, Settings, Privacy; an anonymous one's reporter is not named)
      if (input.mediaIds.length && quoted.authorId !== authorId) {
        const who = quoted.anonymous || !quoted.author.username ? "The person who posted it" : `@${quoted.author.username}`;
        if (quoted.author.footageFrom === "NOBODY") throw new PostError(`${who} does not take footage in response.`, "quoteOfId");
        if (quoted.author.footageFrom === "FOLLOWING" && (quoted.anonymous || !(await tx.follow.count({ where: { followerId: quoted.authorId, userId: authorId } })))) throw new PostError(`${who} takes footage in response only from people they follow.`, "quoteOfId");
        if (quoted.incidentId && !placeHeld(quoted)) respondsInEvent = quoted.incidentId;
      }
    }

    // (in a community: its author must be in it, lib/social/communities.ts)
    if (input.communityId && !input.parentId && !(await tx.communityMember.count({ where: { communityId: input.communityId, userId: authorId } }))) {
      throw new PostError("Join the community to post in it.", "communityId");
    }

    if (input.mediaIds.length) {
      const owned = await tx.mediaAsset.count({ where: { id: { in: input.mediaIds }, uploaderId, status: "READY", postId: null } });
      if (owned !== new Set(input.mediaIds).size) throw new PostError("An attached file is not available. Upload it again.", "mediaIds");
      // (a sound recording is a report of its own, for when filming is not safe: one, in a post of its own; never in a
      // reply or a clip, where a voice recording belongs in a message)
      const sounds = await tx.mediaAsset.count({ where: { id: { in: input.mediaIds }, kind: "AUDIO" } });
      if (sounds && (input.parentId || input.clip || sounds > 1)) throw new PostError("A sound recording is posted on its own, one to a post: not in a reply or a clip.", "mediaIds");
    }
    if (input.clip) {
      // a clip is a picture, or a short video: checked against the file as the site stored it, not what the device says
      const taken = await tx.mediaAsset.findUnique({ where: { id: input.mediaIds[0] }, select: { kind: true, durationSeconds: true } });
      if (taken?.kind !== "VIDEO" && taken?.kind !== "IMAGE") throw new PostError("A clip is a picture or a video.", "mediaIds");
      if (taken.kind === "VIDEO" && (taken.durationSeconds === null || taken.durationSeconds > CLIP_MAX_SECONDS + 1)) {
        throw new PostError("That video is too long for a clip. Post it as a report instead.", "mediaIds");
      }
    }

    // (a comment written with no connection keeps the time it was written: believed within two days, never ahead of now)
    const written = input.parentId && input.writtenAt ? new Date(input.writtenAt) : null;
    const writtenAt = written && written.getTime() <= Date.now() && Date.now() - written.getTime() < 2 * 86_400_000 ? written : undefined;
    const post = await tx.post.create({
      data: {
        ...(writtenAt ? { createdAt: writtenAt } : {}),
        type: input.type,
        authorId,
        clientId,
        clip: Boolean(input.clip),
        headline: input.headline ?? null,
        body: input.body,
        eventAt: input.eventAt ?? null,
        locationId: input.place ? await placeFor(tx, input.place) : null,
        // an exact position is kept only when the reporter gave one for this post; a teen's never is (lib/accounts/teens.ts),
        // and nor is an anonymous post's: an exact spot can name who was there (CLAUDE.md, "Anonymous posts are never exact")
        preciseLocationOptIn: Boolean(input.precise) && !author?.teen && !anonymous,
        preciseLatitude: author?.teen || anonymous ? null : input.precise?.latitude ?? null,
        preciseLongitude: author?.teen || anonymous ? null : input.precise?.longitude ?? null,
        parentId: input.parentId ?? null,
        rootId,
        challengesClaimId: challengedClaimId,
        quoteOfId: input.quoteOfId ?? null,
        quoted: Boolean(input.quoteOfId),
        sensitive: Boolean(input.sensitive),
        aiMade: Boolean(input.aiMade),
        stance: input.parentId ? null : input.stance ?? "FIRSTHAND",
        anonymous,
        communityId: input.parentId ? null : input.communityId ?? null,
        asking: !input.parentId && input.asking === true,
        appeal: input.parentId ? null : input.appeal ?? null,
        // ("Location delay": its place shown only after a while, so it cannot lead anyone to the reporter at once)
        placeShownAt: !input.parentId && input.place && (input.placeDelay ?? author?.placeDelayMinutes ?? 0) > 0 ? new Date(Date.now() + (input.placeDelay ?? author!.placeDelayMinutes) * 60_000) : null,
        // (a clip's genre: the feed of the clips it is in, lib/clips/genres.ts; its Topic row is made the first time)
        topicId: input.clip && input.genre ? await genreTopic(tx, input.genre) : null,
      },
      select: { id: true },
    });
    if (input.event) {
      await tx.event.create({ data: { postId: post.id, startsAt: input.event.startsAt, endsAt: input.event.endsAt ?? null, place: input.event.place } });
    }
    if (input.poll) {
      await tx.poll.create({
        data: { postId: post.id, closesAt: closesAfter(input.poll.days), options: { create: input.poll.options.map((text, position) => ({ position, text })) } },
      });
    }

    // (how each file was made: recorded with the app's camera, which says so, or else chosen from the phone; and how far
    // from the place it was recorded, as the phone worked out: lib/posts/capture.ts)
    if (input.mediaIds.length) await tx.mediaAsset.updateMany({ where: { id: { in: input.mediaIds }, uploaderId }, data: { postId: post.id, capturedInApp: false } });
    for (const [mediaId, made] of Object.entries(input.capture ?? {})) {
      if (!made.inApp || !input.mediaIds.includes(mediaId)) continue;
      // (when the camera finished recording it, by the phone's clock: so a video's start, for the angles of an event,
      // lib/events/angles.ts. Believed only if it is within the last two days and not ahead of now.)
      const ended = made.at ? new Date(made.at) : null;
      const plausible = ended && ended.getTime() <= Date.now() + 60_000 && Date.now() - ended.getTime() < 2 * 86_400_000;
      const file = plausible ? await tx.mediaAsset.findUnique({ where: { id: mediaId }, select: { durationSeconds: true } }) : null;
      const capturedAt = plausible ? new Date(ended.getTime() - (file?.durationSeconds ?? 0) * 1000) : undefined;
      await tx.mediaAsset.updateMany({ where: { id: mediaId, uploaderId: authorId }, data: { capturedInApp: true, capturedDistance: made.distance ?? null, ...(capturedAt ? { capturedAt } : {}), ...(made.sha256 ? { captureSha256: made.sha256 } : {}), ...(made.heading !== undefined ? { captureHeading: made.heading } : {}) } });
    }
    for (const link of input.links) {
      await tx.postLink.create({ data: { postId: post.id, url: link.url, title: link.title ?? null, sourceId: await sourceForUrl(tx, link.url, "NEWS_ARTICLE") } });
    }

    const claimIds: string[] = [];
    const ordered = [...input.claims].sort((a, b) => a.start - b.start);
    for (const [position, claim] of ordered.entries()) {
      const row = await tx.claim.create({
        data: { postId: post.id, position, text: input.body.slice(claim.start, claim.end).trim(), startOffset: claim.start, endOffset: claim.end },
        select: { id: true },
      });
      claimIds.push(row.id);
      for (const evidence of claim.evidence) {
        const resolved = await resolveEvidence(tx, evidence, authorId, uploaderId);
        await tx.evidence.create({ data: { claimId: row.id, type: evidence.type, title: evidence.title ?? null, note: evidence.note ?? null, submittedById: authorId, ...resolved } });
      }
    }

    if (input.challenge && challengedClaimId) {
      for (const evidence of input.challenge.evidence) {
        const resolved = await resolveEvidence(tx, evidence, authorId, uploaderId);
        await tx.counterEvidence.create({
          data: { claimId: challengedClaimId, type: evidence.type, title: evidence.title ?? null, explanation: evidence.note ?? input.challenge.explanation, submittedById: authorId, ...resolved },
        });
      }
    }
    return { id: post.id, rootId: rootId ?? post.id, claimIds, challengedClaimId, parentAuthorId, challenged, quotedAuthorId, rootAuthorId, rootAnonymous, anonymous, respondsInEvent };
    })
    .catch(async (error: unknown) => {
      // the same post sent twice at the same moment: the second finds the first's identifier taken
      if (clientId && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const first = await alreadyPublished();
        if (first) return { ...first, claimIds: [] as string[], challengedClaimId: null, parentAuthorId: null, challenged: null, quotedAuthorId: null, rootAuthorId: null, rootAnonymous: false, anonymous: false, respondsInEvent: null, again: true };
      }
      throw error;
    });
  if ("again" in created) return { id: created.id, rootId: created.rootId };
  // A comment the post's author has asked to see first waits for them (approval, restrict, Limits, a word they hide:
  // lib/safety/comments.ts): only its writer and they see it, and nobody else is told of it until it is approved.
  const held = created.rootAuthorId ? await holdFor(created.rootAuthorId, authorId, [input.headline ?? "", input.body].join(" "), { challenge: Boolean(input.challenge), anonymous: created.rootAnonymous }) : null;
  if (held && created.rootAuthorId) {
    await db.post.update({ where: { id: created.id }, data: { removedAt: new Date(), removedById: authorId, removalReason: "PENDING" } });
    await notify({ userId: created.rootAuthorId, kind: "COMMENT_WAITING", actorId: authorId, postId: created.id, detail: input.body });
    await queueLanguage(created.id);
    return { id: created.id, rootId: created.rootId, waiting: true };
  }
  // (an anonymous post's notifications do not say who: lib/posts/anonymous.ts)
  const actorId = created.anonymous ? null : authorId;

  // A reply by the person whose post it is may continue their thread (lib/posts/threads.ts): its count kept right.
  if (input.parentId) await recountThread(created.rootId, { by: authorId });

  // The person whose claim is challenged is told so; the person replied to is told of the reply (once, not twice).
  if (created.challenged && created.challengedClaimId) {
    await notify({ userId: created.challenged.authorId, kind: "CHALLENGE", actorId, postId: created.id, claimId: created.challengedClaimId, detail: created.challenged.text });
  }
  if (created.parentAuthorId && created.parentAuthorId !== created.challenged?.authorId) {
    await notify({ userId: created.parentAuthorId, kind: "REPLY", actorId, postId: created.id, detail: input.body });
  }
  // An event: whoever says they are going is reminded an hour before it starts (lib/posts/events.ts).
  if (input.event) {
    const event = await db.event.findUnique({ where: { postId: created.id }, select: { id: true, startsAt: true } });
    if (event && event.startsAt.getTime() - REMIND_BEFORE_MS > Date.now()) {
      await enqueue(EVENT_REMINDER_JOB, { eventId: event.id }, { dedupeKey: event.id, runAt: new Date(event.startsAt.getTime() - REMIND_BEFORE_MS) }).catch((error: unknown) => console.error("an event's reminder could not be queued", error));
    }
  }
  // The person quoted is told, with what was said about their post.
  if (created.quotedAuthorId) await notify({ userId: created.quotedAuthorId, kind: "QUOTE", actorId, postId: created.id, detail: input.body });
  // Anyone mentioned (@their_username) is told, unless they have just been told of this post for another reason.
  await notifyMentions(authorId, created.id, [input.headline ?? "", input.body].join(" "), [created.parentAuthorId, created.challenged?.authorId, created.quotedAuthorId], { anonymous: created.anonymous });

  // An exact position is checked for safety (lib/places/protect.ts: until then it is shown only to about 500 metres) and
  // put into words (lib/places/spot.ts) in the background; and the language it is in is told (lib/posts/translation.ts),
  // so that readers in another language are offered a translation.
  if (input.precise && !author?.teen && !created.anonymous) {
    await queueSpotCheck(created.id);
    await queueSpotName(created.id);
  }
  await queueLanguage(created.id);
  // (captions for what its videos say, made by the AI in the background: lib/media/auto-captions.ts)
  await queueCaptions(created.id);
  // The people who asked to be told of reports from this place are, in the background (lib/notifications/nearby.ts): queued only
  // when someone there has asked.
  // (anyone who asked: their place may be this one, or within the radius they chose, or one they watch, with its alerts
  // on; and with a location delay, not until the place is shown)
  // So are those whose saved searches find it (lib/search/saved.ts), when anyone has one.
  if (!input.parentId) {
    const placed = await db.post.findUnique({ where: { id: created.id }, select: { locationId: true, placeShownAt: true } });
    const when = placed?.placeShownAt ? { runAt: placed.placeShownAt } : {};
    const listening = placed?.locationId
      ? (await db.user.count({ where: { nearbyAlerts: true, id: { not: authorId } } })) + (await db.follow.count({ where: { locationId: placed.locationId, alerts: true, followerId: { not: authorId } } }))
      : 0;
    if (listening > 0) await enqueue(NEARBY_JOB, { postId: created.id }, { dedupeKey: created.id, ...when }).catch((error: unknown) => console.error("a report's place could not be told", error));
    if (await anySavedSearch()) await enqueue(SEARCH_JOB, { postId: created.id }, { dedupeKey: created.id, ...when }).catch((error: unknown) => console.error("saved searches could not be told of a post", error));
    // (and the followers who turned their bell on for the author: never for an anonymous post, lib/notifications/followed.ts)
    if (!created.anonymous && (await anyBellFor(authorId))) await enqueue(FOLLOWED_JOB, { postId: created.id }, { dedupeKey: created.id, ...when }).catch((error: unknown) => console.error("bells could not be rung for a post", error));
  }

  // Footage someone else posted first is credited to them (lib/media/originals.ts).
  if (input.mediaIds.length) {
    await creditOriginals(created.id);
    await enqueue(NEAR_COPY_JOB, { postId: created.id }, { dedupeKey: created.id });
  }

  // A report of an event joins its page (lib/events); an event that is gone, or merged away, leaves it on its own.
  // (a first report: a welcome, and how to report safely and well, /learn)
  if (!input.parentId && !input.asking && (await db.post.count({ where: { authorId, parentId: null, asking: false } })) === 1) await notify({ userId: authorId, kind: "FIRST_REPORT" });
  const eventId = input.parentId ? null : input.incidentId ?? created.respondsInEvent;
  if (eventId) {
    const { addToEvent, EventError } = await import("@/lib/events");
    await addToEvent(authorId, created.id, eventId).catch((error: unknown) => {
      if (!(error instanceof EventError)) throw error;
    });
  }

  // Badges and visibility, then the analysis in the background.
  for (const claimId of [...created.claimIds, ...(created.challengedClaimId ? [created.challengedClaimId] : [])]) await claimChanged(claimId);
  if (created.claimIds.length === 0) await refreshPostScore(created.id);

  // The rest of a thread written before it was posted: each part after the one before, as its author adding to their
  // own thread would (lib/posts/threads.ts), and kept once however often it is sent (each its own clientId).
  let after = created.id;
  for (const [index, part] of (input.parentId ? [] : input.parts ?? []).entries()) {
    const again = options.clientId ? { clientId: `${options.clientId}:part-${index + 2}` } : {};
    after = (await createPost(authorId, { type: REPLY_TYPE, body: part, parentId: after }, { ...again, ...(options.team ? { team: options.team } : {}) })).id;
  }
  return { id: created.id, rootId: created.rootId };
}
