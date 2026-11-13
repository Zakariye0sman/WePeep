// Event pages (the owner's spec, 29 October 2026, "Events, map and breaking news"): one incident and all its coverage,
// in a timeline (prisma: Incident; a post's own "event", a time people say they are going to, is Event).
//
// - An event is started from a report, by its reporter or a verifier, and other reports are added to it the same way
//   (or by a moderator, who can also merge two events that turn out to be one, and take a report out of one).
// - At its top, "What we know / What we don't": short notes by verifiers, moderators and whoever started it, shown at
//   once; background a trusted contributor (a verifier) adds is shown once a moderator approves it ("Wiki-style event
//   context added by trusted contributors and reviewed by moderators").
// - "Official responses": the posts on it by official accounts (User.officialAs, given from the server), above the reports.
// - "Picked up by": the news outlets its reports and their evidence link to.
// - Follow it, to be told as it develops (at most once an hour); its page says what is new "Since you last checked".
// - "Ask a witness": questions anyone may ask, answered in public by the people who reported it or said they saw it.
// - "Mark yourself safe", on a serious event: seen by the people who follow you, and told to the ones you follow back.
// - "Anyone nearby?": a request for it to be covered, on the board and to the people near it who asked to be told. Never
//   on a serious event: nobody is asked to go towards danger.
import { db } from "@/lib/db";
import { placeHeld } from "@/lib/posts/anonymous";
import { exactShown } from "@/lib/places/shown-spot";
import { notify } from "@/lib/notifications";
import { DISTANCE_MAX, metresBetween } from "@/lib/posts/capture";
import { NEARBY_KM } from "@/lib/posts/ranking";
import { verifierKind } from "@/lib/posts/verification";
import type { VerifierKind } from "@/generated/prisma/client";

export class EventError extends Error {}

export const TITLE_MAX = 140;
export const NOTE_MAX = 400;
export const QUESTION_MAX = 300;
export const ANSWER_MAX = 600;
export const REQUEST_MAX = 280;
/** Followers are told of news on an event at most once in this long. */
export const UPDATE_EVERY_MS = 60 * 60_000;
/** An event with something added in this long is developing (Home's "Developing stories"). */
export const DEVELOPING_EVENT_HOURS = 6;
/** The most people one "Anyone nearby?" reaches. */
export const COVERAGE_TOLD_MAX = 100;
/** An account younger than this cannot ask "Anyone nearby?" (accounts made to send alarms). */
export const COVERAGE_ACCOUNT_HOURS = 24;

type Person = { id: string; role: string; verifierAs: VerifierKind | null; createdAt: Date };

async function personOf(userId: string): Promise<Person> {
  const person = await db.user.findUnique({ where: { id: userId }, select: { id: true, role: true, verifierAs: true, createdAt: true } });
  if (!person) throw new EventError("Sign in first.");
  return person;
}
const isModerator = (person: { role: string }) => person.role === "MODERATOR" || person.role === "ADMIN";
/** Verifiers (and moderators): they keep events in order. */
const curates = (person: Person) => verifierKind(person) !== null;

const clean = (text: string, max: number, what: string) => {
  const words = text.replace(/\s+/g, " ").trim();
  if (words.length < 3) throw new EventError(`Write the ${what} first.`);
  if (words.length > max) throw new EventError(`Keep the ${what} under ${max} characters.`);
  return words;
};

async function liveEvent(incidentId: string) {
  const incident = await db.incident.findUnique({ where: { id: incidentId }, select: { id: true, title: true, serious: true, startedById: true, mergedIntoId: true, locationId: true, latitude: true, longitude: true } });
  if (!incident) throw new EventError("That event is not there any more.");
  if (incident.mergedIntoId) throw new EventError("That event was merged into another.");
  return incident;
}

/** Tells an event's followers that it has news, unless they were told in the last hour. */
async function tellFollowers(incidentId: string, title: string, actorId: string | null, now = new Date(), except: string | null = actorId) {
  const followers = await db.incidentFollow.findMany({ where: { incidentId, userId: except ? { not: except } : undefined }, select: { userId: true } });
  for (const { userId } of followers) {
    const lately = await db.notification.count({ where: { userId, kind: "EVENT_UPDATE", incidentId, createdAt: { gt: new Date(now.getTime() - UPDATE_EVERY_MS) } } });
    if (!lately) await notify({ userId, kind: "EVENT_UPDATE", actorId, incidentId, detail: title });
  }
}

/** Starts an event from a report (its reporter, or a verifier): the report is its first. Returns the event's id. */
export async function startEvent(userId: string, postId: string, title?: string): Promise<string> {
  const person = await personOf(userId);
  const post = await db.post.findUnique({
    where: { id: postId },
    select: { authorId: true, parentId: true, removedAt: true, incidentId: true, headline: true, body: true, locationId: true, placeShownAt: true, anonymous: true, spotCheckedAt: true, spotWidened: true, preciseLocationOptIn: true, preciseLatitude: true, preciseLongitude: true, location: { select: { latitude: true, longitude: true } } },
  });
  if (!post || post.removedAt || post.parentId) throw new EventError("Only a report that is still up can start an event.");
  if (post.authorId !== userId && !curates(person)) throw new EventError("Only its reporter or a verifier can start an event from a report.");
  if (post.incidentId) throw new EventError("That report is part of an event already.");
  // (at the report's own spot only where that is shown exactly: lib/places/protect.ts; never an anonymous one's)
  const exact = exactShown(post);
  // (a report whose place its reporter holds back for a while gives the event no place: an event's page says where it
  // is, at once; lib/posts/anonymous.ts)
  const held = placeHeld(post);
  const made = await db.incident.create({
    data: {
      title: clean(title?.trim() || post.headline || post.body.slice(0, TITLE_MAX), TITLE_MAX, "title"),
      locationId: held ? null : post.locationId,
      latitude: held ? null : exact ? post.preciseLatitude : post.location?.latitude ?? null,
      longitude: held ? null : exact ? post.preciseLongitude : post.location?.longitude ?? null,
      startedById: userId,
      posts: { connect: { id: postId } },
    },
    select: { id: true },
  });
  await db.incidentFollow.create({ data: { userId, incidentId: made.id } });
  return made.id;
}

/** Adds a report to an event (its reporter, or a verifier); its followers are told. */
export async function addToEvent(userId: string, postId: string, incidentId: string): Promise<void> {
  const person = await personOf(userId);
  const incident = await liveEvent(incidentId);
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, parentId: true, removedAt: true, headline: true, anonymous: true, placeShownAt: true } });
  if (!post || post.removedAt || post.parentId) throw new EventError("Only a report that is still up can be added to an event.");
  if (post.authorId !== userId && !curates(person)) throw new EventError("Only its reporter or a verifier can add a report to an event.");
  await db.post.update({ where: { id: postId }, data: { incidentId } });
  await db.incident.update({ where: { id: incidentId }, data: { updatedAt: new Date() } });
  // (followers are told, but not who an anonymous report is by; nor, while its place is held back, that it is there)
  if (!placeHeld(post)) await tellFollowers(incidentId, incident.title, post.anonymous ? null : post.authorId, new Date(), post.authorId);
}

/** Takes a report out of its event (its reporter, or a verifier): it was not of this incident. */
export async function takeOutOfEvent(userId: string, postId: string): Promise<void> {
  const person = await personOf(userId);
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true } });
  if (!post) throw new EventError("That report is not there any more.");
  if (post.authorId !== userId && !curates(person)) throw new EventError("Only its reporter or a verifier can take a report out of an event.");
  await db.post.update({ where: { id: postId }, data: { incidentId: null } });
}

/** One event turns out to be another (a verifier or moderator): everything of `fromId` goes to `intoId`. */
export async function mergeEvents(userId: string, fromId: string, intoId: string): Promise<void> {
  const person = await personOf(userId);
  if (!curates(person)) throw new EventError("Only a verifier or a moderator can merge events.");
  if (fromId === intoId) throw new EventError("An event cannot be merged into itself.");
  await liveEvent(fromId);
  await liveEvent(intoId);
  const follows = await db.incidentFollow.findMany({ where: { incidentId: fromId }, select: { userId: true } });
  const safe = await db.safeCheck.findMany({ where: { incidentId: fromId }, select: { userId: true } });
  await db.$transaction([
    db.post.updateMany({ where: { incidentId: fromId }, data: { incidentId: intoId } }),
    db.incidentNote.updateMany({ where: { incidentId: fromId }, data: { incidentId: intoId } }),
    db.incidentQuestion.updateMany({ where: { incidentId: fromId }, data: { incidentId: intoId } }),
    db.coverageRequest.updateMany({ where: { incidentId: fromId }, data: { incidentId: intoId } }),
    db.incidentFollow.createMany({ data: follows.map(({ userId: follower }) => ({ userId: follower, incidentId: intoId })), skipDuplicates: true }),
    db.safeCheck.createMany({ data: safe.map(({ userId: marked }) => ({ userId: marked, incidentId: intoId })), skipDuplicates: true }),
    db.incidentFollow.deleteMany({ where: { incidentId: fromId } }),
    db.safeCheck.deleteMany({ where: { incidentId: fromId } }),
    db.incident.update({ where: { id: fromId }, data: { mergedIntoId: intoId } }),
    db.incident.update({ where: { id: intoId }, data: { updatedAt: new Date() } }),
  ]);
}

/** Says whether people may be hurt or in danger there (a verifier or moderator). */
/** Memorial mode (the spec: "Memorial mode for event pages about deaths, with quieter design"): a curator's choice. */
export async function setMemorial(userId: string, incidentId: string, memorial: boolean): Promise<void> {
  const person = await personOf(userId);
  if (!curates(person)) throw new EventError("Only a verifier or a moderator can do that.");
  await liveEvent(incidentId);
  await db.incident.update({ where: { id: incidentId }, data: { memorial } });
  if (memorial) await db.coverageRequest.updateMany({ where: { incidentId, closedAt: null }, data: { closedAt: new Date() } });
}

export async function setSerious(userId: string, incidentId: string, serious: boolean): Promise<void> {
  const person = await personOf(userId);
  if (!curates(person)) throw new EventError("Only a verifier or a moderator can say an event is serious.");
  await liveEvent(incidentId);
  await db.incident.update({ where: { id: incidentId }, data: { serious } });
  // (nobody is asked to go towards danger: open requests close)
  if (serious) await db.coverageRequest.updateMany({ where: { incidentId, closedAt: null }, data: { closedAt: new Date() } });
}

/**
 * A note on the card at the top: what is known, what is not yet (verifiers, moderators and whoever started the event,
 * shown at once), or background (verifiers: shown once a moderator approves it). Its followers are told of a known fact.
 */
export async function addNote(userId: string, incidentId: string, kind: "KNOWN" | "UNKNOWN" | "BACKGROUND" | "SUPPORT" | "OUTCOME", text: string, sourceUrl?: string | null): Promise<string> {
  const person = await personOf(userId);
  const incident = await liveEvent(incidentId);
  const mayCard = curates(person) || incident.startedById === userId;
  // (help for those affected comes from curators alone: a crisis line must be right)
  if (kind === "BACKGROUND" || kind === "SUPPORT" ? !curates(person) : !mayCard) throw new EventError("Only verifiers, moderators and whoever started the event can write on its card.");
  let source: string | null = null;
  if (sourceUrl?.trim()) {
    try {
      const url = new URL(sourceUrl.trim());
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error();
      source = url.toString();
    } catch {
      throw new EventError("That is not a link to a source.");
    }
  }
  const now = new Date();
  const approved = kind !== "BACKGROUND" || isModerator(person);
  const made = await db.incidentNote.create({
    data: { incidentId, kind, text: clean(text, NOTE_MAX, "note"), sourceUrl: source, authorId: userId, approvedAt: approved ? now : null, approvedById: approved && kind === "BACKGROUND" ? userId : null },
    select: { id: true },
  });
  await db.incident.update({ where: { id: incidentId }, data: { updatedAt: now } });
  if (kind === "KNOWN") await tellFollowers(incidentId, incident.title, userId, now);
  return made.id;
}

/** A moderator approves background a trusted contributor added. */
export async function approveNote(userId: string, noteId: string): Promise<void> {
  const person = await personOf(userId);
  if (!isModerator(person)) throw new EventError("Only a moderator approves background.");
  await db.incidentNote.update({ where: { id: noteId }, data: { approvedAt: new Date(), approvedById: userId } });
}

/** Takes a note off the card (no longer so, or now known): whoever may write there. Kept for the record. */
export async function removeNote(userId: string, noteId: string): Promise<void> {
  const person = await personOf(userId);
  const note = await db.incidentNote.findUnique({ where: { id: noteId }, select: { incident: { select: { startedById: true } } } });
  if (!note) throw new EventError("That note is not there any more.");
  if (!curates(person) && note.incident.startedById !== userId) throw new EventError("Only verifiers, moderators and whoever started the event can change its card.");
  await db.incidentNote.update({ where: { id: noteId }, data: { removedAt: new Date() } });
}

/** Follows an event, or stops. Whether they follow it now. */
export async function toggleFollowEvent(userId: string, incidentId: string): Promise<boolean> {
  await liveEvent(incidentId);
  const deleted = await db.incidentFollow.deleteMany({ where: { userId, incidentId } });
  if (deleted.count) return false;
  await db.incidentFollow.create({ data: { userId, incidentId } });
  return true;
}

/** "Since you last checked" (for a follower): what was added since they last opened the page. Then it is marked seen. */
export async function catchUp(userId: string, incidentId: string, now = new Date()) {
  const follow = await db.incidentFollow.findUnique({ where: { userId_incidentId: { userId, incidentId } }, select: { seenAt: true } });
  if (!follow) return null;
  const since = follow.seenAt;
  const [posts, notes, verdicts] = await Promise.all([
    db.post.findMany({ where: { incidentId, removedAt: null, createdAt: { gt: since }, authorId: { not: userId } }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, headline: true, body: true } }),
    db.incidentNote.count({ where: { incidentId, removedAt: null, approvedAt: { not: null }, createdAt: { gt: since } } }),
    db.verification.count({ where: { post: { incidentId }, createdAt: { gt: since } } }),
  ]);
  await db.incidentFollow.update({ where: { userId_incidentId: { userId, incidentId } }, data: { seenAt: now } });
  return { since, posts, notes, verdicts };
}

/** Whether someone may answer questions on an event: they reported it, or said they saw one of its reports. */
async function wasThere(userId: string, incidentId: string): Promise<boolean> {
  const [reported, saw] = await Promise.all([
    db.post.count({ where: { incidentId, authorId: userId, removedAt: null } }),
    db.vote.count({ where: { userId, kind: "CORROBORATE", post: { incidentId } } }),
  ]);
  return reported + saw > 0;
}

/**
 * Asking about an event, one way (the owner, 13 November 2026, from the review of the app: "Three ways to ask people
 * nearby ... Merge them into one"): a question, answered in public by people who were there; and, if the asker wants,
 * the same words to the people near it who asked to be told, to go and report it (`requestCoverage`: never for a serious
 * event). Gives back the question.
 */
export async function askAboutEvent(userId: string, incidentId: string, text: string, options: { nearby?: boolean } = {}, now = new Date()): Promise<string> {
  // (asking people nearby is checked first: nothing is asked at all if it cannot be)
  if (options.nearby) {
    const incident = await liveEvent(incidentId);
    if (incident.serious) throw new EventError("Nobody is asked to go to a serious event: people may be in danger there. Ask without asking people nearby to go.");
  }
  const question = await askQuestion(userId, incidentId, text);
  if (options.nearby) await requestCoverage(userId, incidentId, text, now);
  return question;
}

/** "Ask a witness": a question about the event, to be answered in public. */
export async function askQuestion(userId: string, incidentId: string, text: string): Promise<string> {
  await liveEvent(incidentId);
  const recent = await db.incidentQuestion.count({ where: { askerId: userId, createdAt: { gt: new Date(Date.now() - 60 * 60_000) } } });
  if (recent >= 10) throw new EventError("You have asked a lot of questions in the last hour. Please try again a little later.");
  return (await db.incidentQuestion.create({ data: { incidentId, askerId: userId, text: clean(text, QUESTION_MAX, "question") }, select: { id: true } })).id;
}

/** An answer, by someone who was there; the asker is told. */
export async function answerQuestion(userId: string, questionId: string, text: string): Promise<string> {
  const question = await db.incidentQuestion.findUnique({ where: { id: questionId }, select: { incidentId: true, askerId: true, removedAt: true } });
  if (!question || question.removedAt) throw new EventError("That question is not there any more.");
  if (!(await wasThere(userId, question.incidentId))) throw new EventError("Questions are answered by people who were there: who reported it, or said they saw it.");
  const made = await db.incidentAnswer.create({ data: { questionId, authorId: userId, text: clean(text, ANSWER_MAX, "answer") }, select: { id: true } });
  await notify({ userId: question.askerId, kind: "QUESTION_ANSWERED", actorId: userId, incidentId: question.incidentId });
  return made.id;
}

/** "Mark yourself safe" near a serious event; the people they follow who follow them back are told. Whether marked now. */
export async function toggleSafe(userId: string, incidentId: string): Promise<boolean> {
  const incident = await liveEvent(incidentId);
  if (!incident.serious) throw new EventError("Marking yourself safe is for serious events.");
  const deleted = await db.safeCheck.deleteMany({ where: { userId, incidentId } });
  if (deleted.count) return false;
  await db.safeCheck.create({ data: { userId, incidentId } });
  // (friends and family: the people who follow them and whom they follow)
  const following = await db.follow.findMany({ where: { followerId: userId, userId: { not: null } }, select: { userId: true } });
  const friends = await db.follow.findMany({ where: { userId, followerId: { in: following.map((one) => one.userId!) } }, select: { followerId: true } });
  for (const friend of friends) await notify({ userId: friend.followerId, kind: "MARKED_SAFE", actorId: userId, incidentId, detail: incident.title });
  return true;
}

/**
 * "Anyone nearby?": asks for an event to be covered. It goes on the board, and to the people whose place is within
 * NEARBY_KM of it and who asked to be told (at most COVERAGE_TOLD_MAX). Never for a serious event.
 */
export async function requestCoverage(userId: string, incidentId: string, text: string, now = new Date()): Promise<string> {
  const person = await personOf(userId);
  const incident = await liveEvent(incidentId);
  if (incident.serious) throw new EventError("Nobody is asked to go to a serious event: people may be in danger there. Reports from people already there are welcome.");
  if (now.getTime() - person.createdAt.getTime() < COVERAGE_ACCOUNT_HOURS * 3_600_000) throw new EventError("A new account cannot ask people nearby yet. Please try again tomorrow.");
  const open = await db.coverageRequest.count({ where: { requesterId: userId, closedAt: null } });
  if (open >= 5) throw new EventError("You have five requests open. Close one first.");
  const words = clean(text, REQUEST_MAX, "request");
  const made = await db.coverageRequest.create({ data: { incidentId, requesterId: userId, text: words }, select: { id: true } });
  for (const near of await peopleNear(incident, userId)) {
    await notify({ userId: near, kind: "COVERAGE_REQUEST", actorId: userId, incidentId, detail: incident.title });
  }
  return made.id;
}

/** The people who asked to be told of requests, whose place is within NEARBY_KM of the event (or is its place). */
async function peopleNear(incident: { locationId: string | null; latitude: number | null; longitude: number | null }, requesterId: string): Promise<string[]> {
  const asked = await db.user.findMany({
    where: { coverageAlerts: true, id: { not: requesterId }, homeLocationId: { not: null } },
    select: { id: true, homeLocationId: true, homeLocation: { select: { latitude: true, longitude: true } } },
    take: 5000,
  });
  const at = incident.latitude !== null && incident.longitude !== null ? { latitude: incident.latitude, longitude: incident.longitude } : null;
  return asked
    .filter((one) => {
      if (one.homeLocationId === incident.locationId) return true;
      const home = one.homeLocation;
      if (!at || home?.latitude == null || home.longitude == null) return false;
      return metresBetween(at, { latitude: home.latitude, longitude: home.longitude }) <= Math.min(DISTANCE_MAX, NEARBY_KM * 1000);
    })
    .slice(0, COVERAGE_TOLD_MAX)
    .map((one) => one.id);
}

/** Offers to cover a request; its requester is told (once). */
export async function claimCoverage(userId: string, requestId: string): Promise<void> {
  const request = await db.coverageRequest.findUnique({ where: { id: requestId }, select: { requesterId: true, closedAt: true, incidentId: true } });
  if (!request || request.closedAt) throw new EventError("That request is closed.");
  if (request.requesterId === userId) throw new EventError("That is your own request.");
  const had = await db.coverageClaim.findUnique({ where: { requestId_userId: { requestId, userId } }, select: { userId: true } });
  if (had) return;
  await db.coverageClaim.create({ data: { requestId, userId } });
  await notify({ userId: request.requesterId, kind: "COVERAGE_CLAIMED", actorId: userId, incidentId: request.incidentId });
}

/** Closes a request (its requester, or a moderator). */
export async function closeRequest(userId: string, requestId: string): Promise<void> {
  const person = await personOf(userId);
  const request = await db.coverageRequest.findUnique({ where: { id: requestId }, select: { requesterId: true } });
  if (!request) throw new EventError("That request is not there any more.");
  if (request.requesterId !== userId && !isModerator(person)) throw new EventError("Only who asked can close a request.");
  await db.coverageRequest.update({ where: { id: requestId }, data: { closedAt: new Date() } });
}

/** Home's "Developing stories": events something was added to in the last hours, the latest first (never by how many looked). */
export function developingEvents(now = new Date(), take = 8) {
  return db.incident.findMany({
    where: { mergedIntoId: null, updatedAt: { gt: new Date(now.getTime() - DEVELOPING_EVENT_HOURS * 3_600_000) }, posts: { some: { removedAt: null } } },
    orderBy: { updatedAt: "desc" },
    take,
    select: { id: true, title: true, serious: true, updatedAt: true, location: { select: { name: true } }, _count: { select: { posts: { where: { removedAt: null } } } } },
  });
}

/** The open requests on the assignment board, the newest first. */
export function openRequests(take = 100) {
  return db.coverageRequest.findMany({
    where: { closedAt: null, incident: { mergedIntoId: null, serious: false } },
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      text: true,
      createdAt: true,
      requesterId: true,
      requester: { select: { username: true, displayName: true } },
      incident: { select: { id: true, title: true, location: { select: { name: true } } } },
      claims: { select: { userId: true, user: { select: { username: true, displayName: true } } } },
    },
  });
}

/** Events a report could be added to: recent ones, those near its place first. */
export async function eventsFor(post: { locationId: string | null }, now = new Date()) {
  const recent = await db.incident.findMany({
    where: { mergedIntoId: null, updatedAt: { gt: new Date(now.getTime() - 7 * 86_400_000) } },
    orderBy: { updatedAt: "desc" },
    take: 30,
    select: { id: true, title: true, locationId: true, location: { select: { name: true } } },
  });
  return [...recent].sort((one, other) => Number(other.locationId === post.locationId) - Number(one.locationId === post.locationId));
}
