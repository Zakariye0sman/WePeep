// Community and wellbeing (the news app spec, batch 8; docs/features/community.md): thanks and helpful votes, slow mode,
// the moment before a hurtful reply, the weekly recap, the check-in timer, questions to people nearby, watching a place,
// a first report's welcome, memorial mode and the helpful badge. Against a real (temporary) database. People and places
// are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost, PostError } = await import("@/lib/posts/create");
const { feed } = await import("@/lib/posts/queries");
const { verificationQueue } = await import("@/lib/posts/verification");
const { hideWhoAndWhere } = await import("@/lib/posts/anonymous");
const { toggleHelpfulComment, toggleThanks, AppreciationError } = await import("@/lib/posts/appreciation");
const { secondsToWait, setSlowMode, waitWords, SlowModeError } = await import("@/lib/posts/slow-mode");
const { rethinkFor, DISAGREE_WORDS, RETHINK_WORDS } = await import("@/lib/posts/rethink");
const { recapOf, recapWords, sendRecaps } = await import("@/lib/accounts/recap");
const { badgesFor, reporterRecord } = await import("@/lib/accounts/record");
const { checkIn, missedCheckIn, runningCheckIn, startCheckIn } = await import("@/lib/safety/check-in");
const { SafetyError } = await import("@/lib/safety/panic");
const { watchPlace } = await import("@/lib/social/watch");
const { tellNearby, NEARBY_PER_DAY } = await import("@/lib/notifications/nearby");
const { reportersNear } = await import("@/lib/social/directory");
const { requestCoverage, setMemorial, startEvent, EventError } = await import("@/lib/events");
const { resetLimits } = await import("@/lib/moderation/limits");

let made = 0;
async function person(name: string, data: Record<string, unknown> = {}): Promise<string> {
  made += 1;
  const username = `${name}_${made}`;
  return (await db.user.create({ data: { email: `${username}@example.test`, username, createdAt: new Date(Date.now() - 30 * 86_400_000), ...data } as never, select: { id: true } })).id;
}
let words = 0;
async function report(authorId: string, place = "Fenwick"): Promise<string> {
  words += 1;
  return (await createPost(authorId, { type: "REPORT", headline: `The ferry stopped at ${place}, report ${words}`, body: `The ferry stopped running at ${words} past four.`, place })).id;
}
async function question(authorId: string, place = "Fenwick"): Promise<string> {
  words += 1;
  return (await createPost(authorId, { type: "LOCAL_ISSUE", headline: `Why are there sirens, ${words}?`, body: "Heard them for an hour now.", place, asking: true })).id;
}
const comment = async (authorId: string, parentId: string, body: string) => (await createPost(authorId, { type: "DEBATE", body, parentId })).id;
const told = (userId: string, kind: string) => db.notification.count({ where: { userId, kind: kind as never } });
const placeOf = async (postId: string) => (await db.post.findUniqueOrThrow({ where: { id: postId }, select: { locationId: true } })).locationId!;

describe("Thanks and helpful votes", () => {
  it("tells the reporter once, however often it is taken back and given again", async () => {
    resetLimits();
    const ana = await person("ana");
    const reader = await person("reader");
    const id = await report(ana);
    expect(await toggleThanks(reader, id)).toBe(true);
    expect(await toggleThanks(reader, id)).toBe(false);
    expect(await toggleThanks(reader, id)).toBe(true);
    expect(await told(ana, "THANKED")).toBe(1);
    expect(await db.vote.count({ where: { postId: id, kind: "THANK" } })).toBe(1);
  });

  it("is never for one's own post or comment, nor a thanks on a comment", async () => {
    resetLimits();
    const ana = await person("ana");
    const reader = await person("reader");
    const id = await report(ana);
    const reply = await comment(reader, id, "I saw this from the pier as well.");
    await expect(toggleThanks(ana, id)).rejects.toBeInstanceOf(AppreciationError);
    await expect(toggleThanks(ana, reply)).rejects.toBeInstanceOf(AppreciationError);
    await expect(toggleHelpfulComment(reader, reply)).rejects.toBeInstanceOf(AppreciationError);
    await expect(toggleHelpfulComment(reader, id)).rejects.toBeInstanceOf(AppreciationError);
  });

  it("does not raise a post: nothing but its votes changes", async () => {
    resetLimits();
    const ana = await person("ana");
    const id = await report(ana);
    const before = await db.post.findUniqueOrThrow({ where: { id }, select: { status: true, views: true } });
    await toggleThanks(await person("reader"), id);
    expect(await db.post.findUniqueOrThrow({ where: { id }, select: { status: true, views: true } })).toEqual(before);
  });

  it("earns the badge at 25 helpful votes, and not on anonymous comments", async () => {
    expect(badgesFor({ verified: 0, corroborations: 0, corrections: 0, helpfulComments: 24 }).map((badge) => badge.key)).not.toContain("helpful");
    expect(badgesFor({ verified: 0, corroborations: 0, corrections: 0, helpfulComments: 25 }).map((badge) => badge.key)).toContain("helpful");
    resetLimits();
    const ana = await person("ana");
    const talker = await person("talker");
    const post = await report(ana);
    const reply = await comment(talker, post, "The timetable is on the harbour page.");
    const hidden = await comment(talker, post, "I work at the ferry office.");
    await db.post.update({ where: { id: hidden }, data: { anonymous: true } });
    const voters = await Promise.all(Array.from({ length: 25 }, () => person("voter")));
    await db.vote.createMany({ data: voters.flatMap((userId) => [{ userId, kind: "HELPFUL_COMMENT" as const, postId: reply }, { userId, kind: "HELPFUL_COMMENT" as const, postId: hidden }]) });
    expect((await reporterRecord(talker)).badges.map((badge) => badge.key)).toContain("helpful");
    await db.vote.deleteMany({ where: { postId: reply } });
    expect((await reporterRecord(talker)).badges.map((badge) => badge.key)).not.toContain("helpful");
  });
});

describe("Slow mode", () => {
  it("counts the wait from the last comment", () => {
    const now = new Date("2031-01-01T12:00:00Z");
    expect(secondsToWait(null, new Date(now.getTime() - 1000), now)).toBe(0);
    expect(secondsToWait(300, null, now)).toBe(0);
    expect(secondsToWait(300, new Date(now.getTime() - 100_000), now)).toBe(200);
    expect(secondsToWait(60, new Date(now.getTime() - 61_000), now)).toBe(0);
    expect(waitWords(200)).toBe("4 minutes");
    expect(waitWords(45)).toBe("45 seconds");
  });

  it("is set by the reporter or a moderator alone, to one of the times", async () => {
    resetLimits();
    const ana = await person("ana");
    const id = await report(ana);
    await expect(setSlowMode(await person("reader"), id, 60)).rejects.toBeInstanceOf(SlowModeError);
    await expect(setSlowMode(ana, id, 7)).rejects.toBeInstanceOf(SlowModeError);
    await setSlowMode(ana, id, 300);
    await setSlowMode(await person("moderator", { role: "MODERATOR" }), id, null);
    expect((await db.post.findUniqueOrThrow({ where: { id }, select: { slowSeconds: true } })).slowSeconds).toBeNull();
    const reply = await comment(ana, id, "Thanks for reading.");
    await expect(setSlowMode(ana, reply, 60)).rejects.toBeInstanceOf(SlowModeError);
  });

  it("holds each person back, in replies to replies too, but never the reporter", async () => {
    resetLimits();
    const ana = await person("ana");
    const talker = await person("talker");
    const id = await report(ana);
    await setSlowMode(ana, id, 300);
    const first = await comment(talker, id, "Is the ferry running again yet?");
    await expect(comment(talker, id, "Anyone?")).rejects.toThrow(/slow mode/);
    await expect(comment(talker, first, "Still nothing here.")).rejects.toBeInstanceOf(PostError);
    await comment(await person("other"), id, "It came back at five.");
    await comment(ana, id, "I will post when it does.");
    await comment(ana, first, "Not as far as I know.");
    expect(await db.post.count({ where: { rootId: id } })).toBe(4);
  });
});

describe("A moment before posting", () => {
  it("asks about hurtful words, not words that only contain them", () => {
    expect(rethinkFor("You are an idiot.")).toBe(RETHINK_WORDS);
    expect(rethinkFor("SHUT UP about it")).toBe(RETHINK_WORDS);
    expect(rethinkFor("The Scunthorpe train was loud and the trashcan fell.")).toBeNull();
    expect(rethinkFor("It was a stupidly long queue, but moving.")).toBeNull();
  });

  it("asks a bare disagreement to say why, and leaves a reasoned one alone", () => {
    expect(rethinkFor("Wrong.")).toBe(DISAGREE_WORDS);
    expect(rethinkFor("  fake news! ")).toBe(DISAGREE_WORDS);
    expect(rethinkFor("Wrong: the ferry ran at five, I was on it.")).toBeNull();
  });
});

describe("The weekly recap", () => {
  it("says only what there is", () => {
    expect(recapWords({ reports: 1, views: 0, corroborations: 0, thanks: 0 })).toBe("1 report");
    expect(recapWords({ reports: 2, views: 12000, corroborations: 8, thanks: 1 })).toBe("2 reports, seen 12,000 times, corroborated by 8 people and thanked by 1 person");
  });

  it("goes once a week to those who reported in it", async () => {
    resetLimits();
    await db.user.updateMany({ data: { recappedAt: new Date() } });
    const ana = await person("ana");
    const idle = await person("idle");
    const id = await report(ana);
    await db.post.update({ where: { id }, data: { views: 40 } });
    await db.vote.create({ data: { userId: idle, kind: "THANK", postId: id } });
    const now = new Date();
    expect(await recapOf(ana, now)).toMatchObject({ reports: 1, views: 40, thanks: 1 });
    expect(await sendRecaps(now)).toBe(1);
    expect(await told(ana, "IMPACT_RECAP")).toBe(1);
    expect(await told(idle, "IMPACT_RECAP")).toBe(0);
    expect(await sendRecaps(new Date(now.getTime() + 3_600_000))).toBe(0);
  });
});

describe("The check-in timer", () => {
  async function withContact() {
    const ana = await person("ana");
    const friend = await person("friend");
    await db.emergencyContact.create({ data: { userId: ana, contactId: friend } });
    return { ana, friend };
  }

  it("needs an emergency contact, and one of the times", async () => {
    const lone = await person("lone");
    await expect(startCheckIn(lone, 60, "")).rejects.toBeInstanceOf(SafetyError);
    const { ana } = await withContact();
    await expect(startCheckIn(ana, 7, "")).rejects.toBeInstanceOf(SafetyError);
  });

  it("tells the contacts, with the note, when it runs out", async () => {
    const { ana, friend } = await withContact();
    const now = new Date();
    await startCheckIn(ana, 30, "the old mill on Quay Road", now);
    const timer = await runningCheckIn(ana, now);
    expect(timer?.note).toBe("the old mill on Quay Road");
    expect(await missedCheckIn(timer!.id, now)).toBe(0); // (not yet)
    const later = new Date(now.getTime() + 31 * 60_000);
    expect(await missedCheckIn(timer!.id, later)).toBe(1);
    expect(await db.notification.findFirst({ where: { userId: friend, kind: "CHECK_IN_MISSED" }, select: { actorId: true, detail: true } })).toEqual({ actorId: ana, detail: "the old mill on Quay Road" });
    expect(await missedCheckIn(timer!.id, later)).toBe(0); // (once)
  });

  it("tells nobody once they have checked in, and a new timer replaces the old", async () => {
    const { ana, friend } = await withContact();
    const now = new Date();
    await startCheckIn(ana, 30, "", now);
    const first = await runningCheckIn(ana, now);
    await startCheckIn(ana, 60, "", now);
    const second = await runningCheckIn(ana, now);
    expect(second!.id).not.toBe(first!.id);
    await checkIn(ana, now);
    expect(await runningCheckIn(ana, now)).toBeNull();
    const later = new Date(now.getTime() + 2 * 3_600_000);
    expect((await missedCheckIn(first!.id, later)) + (await missedCheckIn(second!.id, later))).toBe(0);
    expect(await told(friend, "CHECK_IN_MISSED")).toBe(0);
  });
});

describe("A question to the people nearby", () => {
  it("is no report: not in Breaking, not for verifiers, not on a record, not among a place's reporters", async () => {
    resetLimits();
    const ana = await person("ana");
    const id = await question(ana);
    expect((await feed({ tab: "breaking", viewerId: ana })).posts.map((post) => post.id)).not.toContain(id);
    expect(JSON.stringify(await verificationQueue())).not.toContain(id);
    expect((await reporterRecord(ana)).reports).toBe(0);
    expect((await reportersNear(await placeOf(id), null)).map((one) => one.id)).not.toContain(ana);
  });

  it("does not count as a first report: the first real one is welcomed, once", async () => {
    resetLimits();
    const ana = await person("ana");
    await question(ana);
    expect(await told(ana, "FIRST_REPORT")).toBe(0);
    await report(ana);
    expect(await told(ana, "FIRST_REPORT")).toBe(1);
    await report(ana);
    expect(await told(ana, "FIRST_REPORT")).toBe(1);
  });

  it("reaches those at that place, as a question", async () => {
    resetLimits();
    const ana = await person("ana");
    const id = await question(ana, "Marlow Sands");
    const local = await person("local", { homeLocationId: await placeOf(id), nearbyAlerts: true });
    expect(await tellNearby(id)).toBe(1);
    expect(await told(local, "ASKED_NEARBY")).toBe(1);
    expect(await told(local, "NEARBY")).toBe(0);
  });
});

describe("Watching a place", () => {
  it("tells them of each report from it, once though it is their own place too", async () => {
    resetLimits();
    const ana = await person("ana");
    const id = await report(ana, "Thornby");
    const place = await placeOf(id);
    const watcher = await person("watcher");
    const both = await person("both", { homeLocationId: place, nearbyAlerts: true });
    await watchPlace(watcher, place, true);
    await watchPlace(both, place, true);
    expect(await tellNearby(id)).toBe(2);
    expect(await told(watcher, "NEARBY")).toBe(1);
    expect(await told(both, "NEARBY")).toBe(1);
  });

  it("keeps the follow when they stop, and only those watching are told", async () => {
    resetLimits();
    const ana = await person("ana");
    const id = await report(ana, "Ashcombe");
    const place = await placeOf(id);
    const watcher = await person("watcher");
    await watchPlace(watcher, place, true);
    await watchPlace(watcher, place, false);
    await db.follow.create({ data: { followerId: await person("follower"), locationId: place } });
    expect(await tellNearby(id)).toBe(0);
    expect(await db.follow.count({ where: { followerId: watcher, locationId: place } })).toBe(1);
  });

  it("shares one limit a day between reports and questions", async () => {
    resetLimits();
    const ana = await person("ana");
    const first = await report(ana, "Bramley");
    const place = await placeOf(first);
    const watcher = await person("watcher");
    await watchPlace(watcher, place, true);
    await tellNearby(first);
    for (let times = 1; times < NEARBY_PER_DAY; times += 1) await tellNearby(await question(ana, "Bramley"));
    await tellNearby(await question(ana, "Bramley"));
    await tellNearby(await report(ana, "Bramley"));
    expect((await told(watcher, "NEARBY")) + (await told(watcher, "ASKED_NEARBY"))).toBe(NEARBY_PER_DAY);
  });

  it("does not name an anonymous reporter, or tell before a held place may be shown", async () => {
    resetLimits();
    const ana = await person("ana");
    const id = await report(ana, "Dunmere");
    const place = await placeOf(id);
    const watcher = await person("watcher");
    await watchPlace(watcher, place, true);
    await db.post.update({ where: { id }, data: { anonymous: true, placeShownAt: new Date(Date.now() + 3_600_000) } });
    expect(await tellNearby(id)).toBe(0);
    await db.post.update({ where: { id }, data: { placeShownAt: null } });
    expect(await tellNearby(id)).toBe(1);
    expect((await db.notification.findFirstOrThrow({ where: { userId: watcher, kind: "NEARBY" }, select: { actorId: true } })).actorId).toBeNull();
    const shown = hideWhoAndWhere({ id, anonymous: true, placeShownAt: null, authorId: ana, author: { id: ana, username: "ana" } }, watcher, new Date());
    expect(JSON.stringify(shown)).not.toContain(ana);
  });
});

describe("Memorial mode", () => {
  it("is a curator's choice, and closes the requests for coverage", async () => {
    resetLimits();
    const ana = await person("ana");
    const id = await startEvent(ana, await report(ana), "The harbour fire");
    await requestCoverage(ana, id, "Is anyone at the harbour wall?");
    await expect(setMemorial(ana, id, true)).rejects.toBeInstanceOf(EventError);
    const moderator = await person("moderator", { role: "MODERATOR" });
    await setMemorial(moderator, id, true);
    expect((await db.incident.findUniqueOrThrow({ where: { id }, select: { memorial: true } })).memorial).toBe(true);
    expect(await db.coverageRequest.count({ where: { incidentId: id, closedAt: null } })).toBe(0);
    await setMemorial(moderator, id, false);
    expect((await db.incident.findUniqueOrThrow({ where: { id }, select: { memorial: true } })).memorial).toBe(false);
  });
});
