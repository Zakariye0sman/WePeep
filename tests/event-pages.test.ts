// Event pages (lib/events, lib/events/page.ts, lib/events/angles.ts): starting one from a report, adding and taking out
// reports, merging, the "What we know" card and background, following and "Since you last checked", asking a witness,
// "Mark yourself safe", "Anyone nearby?" and its danger rule, and the angles on one clock; nearby alerts with a radius
// (lib/notifications/nearby.ts). Against a real (temporary) database. Places and people are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const events = await import("@/lib/events");
const { eventPage } = await import("@/lib/events/page");
const { tellNearby } = await import("@/lib/notifications/nearby");
const { toggleCorroborate } = await import("@/lib/posts/corroboration");
const { resetLimits } = await import("@/lib/moderation/limits");

const HOUR = 3_600_000;
let made = 0;
async function person(name: string, data: Record<string, unknown> = {}): Promise<string> {
  made += 1;
  const username = `${name}_${made}`;
  return (await db.user.create({ data: { email: `${username}@example.test`, username, createdAt: new Date(Date.now() - 7 * 24 * HOUR), ...data } as never, select: { id: true } })).id;
}
let words = 0;
async function report(authorId: string, place = "Kelby Docks", extra: Record<string, unknown> = {}): Promise<string> {
  words += 1;
  return (await createPost(authorId, { type: "REPORT", headline: `Warehouse fire at ${place}, report ${words}`, body: `Smoke over the warehouses, seen at ${words} minutes past six.`, place, ...extra })).id;
}
const told = (userId: string, kind: string) => db.notification.count({ where: { userId, kind: kind as never } });

describe("an event", () => {
  it("is started from a report by its reporter or a verifier, and gathers reports; others cannot add someone else's", async () => {
    resetLimits();
    const ana = await person("ana");
    const ben = await person("ben");
    const checker = await person("checker", { verifierAs: "REVIEWER" });
    const first = await report(ana);
    await expect(events.startEvent(ben, first)).rejects.toThrow(/its reporter or a verifier/);
    const id = await events.startEvent(ana, first, "Warehouse fire at Kelby Docks");
    await expect(events.startEvent(ana, first)).rejects.toThrow(/part of an event already/);
    const second = await report(ben);
    await expect(events.addToEvent(ana, second, id)).rejects.toThrow(/its reporter or a verifier/);
    await events.addToEvent(ben, second, id);
    const third = await report(ben);
    await events.addToEvent(checker, third, id);
    expect(await db.post.count({ where: { incidentId: id } })).toBe(3);
    await events.takeOutOfEvent(ben, third);
    expect(await db.post.count({ where: { incidentId: id } })).toBe(2);
    // (a new report written from the event's page joins it)
    const fourth = await report(ben, "Kelby Docks", { incidentId: id });
    expect((await db.post.findUniqueOrThrow({ where: { id: fourth } })).incidentId).toBe(id);
  });

  it("tells its followers when a report is added, at most once an hour", async () => {
    resetLimits();
    const ana = await person("ana");
    const fan = await person("fan");
    const id = await events.startEvent(ana, await report(ana));
    expect(await events.toggleFollowEvent(fan, id)).toBe(true);
    await events.addToEvent(ana, await report(ana), id);
    await events.addToEvent(ana, await report(ana), id);
    expect(await told(fan, "EVENT_UPDATE")).toBe(1);
    expect(await told(ana, "EVENT_UPDATE")).toBe(0);
  });

  it("says what is new since a follower last opened it", async () => {
    resetLimits();
    const ana = await person("ana");
    const fan = await person("fan");
    const id = await events.startEvent(ana, await report(ana));
    await events.toggleFollowEvent(fan, id);
    await db.incidentFollow.update({ where: { userId_incidentId: { userId: fan, incidentId: id } }, data: { seenAt: new Date() } });
    await new Promise((wait) => setTimeout(wait, 20));
    const added = await report(ana);
    await events.addToEvent(ana, added, id);
    await events.addNote(ana, id, "KNOWN", "Two warehouses are alight; nobody is reported hurt.");
    const caught = await events.catchUp(fan, id);
    expect(caught?.posts.map((post) => post.id)).toEqual([added]);
    expect(caught?.notes).toBe(1);
    expect((await events.catchUp(fan, id))?.posts).toEqual([]);   // (seen now)
  });

  it("has a card of what is known and not, written by verifiers, moderators and its starter; background waits for a moderator", async () => {
    resetLimits();
    const ana = await person("ana");
    const stranger = await person("stranger");
    const checker = await person("checker", { verifierAs: "COMMUNITY" });
    const moderator = await person("moderator", { role: "MODERATOR" });
    const id = await events.startEvent(ana, await report(ana));
    await expect(events.addNote(stranger, id, "KNOWN", "It started in the paint store.")).rejects.toThrow(/Only verifiers/);
    await events.addNote(ana, id, "UNKNOWN", "How it started.");
    await events.addNote(checker, id, "KNOWN", "The fire service is there.", "https://fire.example/incident");
    const background = await events.addNote(checker, id, "BACKGROUND", "The docks had a smaller fire last spring.");
    await expect(events.addNote(checker, id, "KNOWN", "A source that is not a link", "not a link")).rejects.toThrow(/link/);
    let page = await eventPage(id, null);
    if (!page || "moved" in page) throw new Error("no page");
    expect(page.known.map((note) => note.text)).toEqual(["The fire service is there."]);
    expect(page.unknown.map((note) => note.text)).toEqual(["How it started."]);
    expect(page.background).toEqual([]);
    expect(page.pending.map((note) => note.id)).toEqual([background]);
    await expect(events.approveNote(checker, background)).rejects.toThrow(/moderator/);
    await events.approveNote(moderator, background);
    page = await eventPage(id, null);
    if (!page || "moved" in page) throw new Error("no page");
    expect(page.background.map((note) => note.id)).toEqual([background]);
  });

  it("puts official accounts' reports above the rest, and says who picked it up", async () => {
    resetLimits();
    const ana = await person("ana");
    const fire = await person("fire", { officialAs: "Kelby Fire Service" });
    const id = await events.startEvent(ana, await report(ana));
    const official = await report(fire, "Kelby Docks", { incidentId: id });
    const linked = await createPost(ana, { type: "REPORT", headline: "The paper has it too", body: "The Kelby Courier is reporting the fire now.", place: "Kelby Docks", incidentId: id, links: [{ url: "https://kelby-courier.example/fire", title: "Fire at the docks" }] });
    await db.source.updateMany({ where: { links: { some: { postId: linked.id } } }, data: { kind: "NEWS_OUTLET", name: "Kelby Courier" } });
    const page = await eventPage(id, null);
    if (!page || "moved" in page) throw new Error("no page");
    expect(page.official.map((post) => post.id)).toEqual([official]);
    expect(page.reports.map((post) => post.id)).not.toContain(official);
    expect(page.pickedUpBy.map((source) => source.name)).toContain("Kelby Courier");
  });

  it("merges into another: everything goes there, and its page leads there", async () => {
    resetLimits();
    const ana = await person("ana");
    const checker = await person("checker", { verifierAs: "REVIEWER" });
    const fan = await person("fan");
    const one = await events.startEvent(ana, await report(ana));
    const other = await events.startEvent(ana, await report(ana, "Kelby Quay"));
    await events.toggleFollowEvent(fan, one);
    await expect(events.mergeEvents(ana, one, other)).rejects.toThrow(/verifier or a moderator/);
    await events.mergeEvents(checker, one, other);
    expect(await eventPage(one, null)).toEqual({ moved: other });
    expect(await db.post.count({ where: { incidentId: other } })).toBe(2);
    expect(await db.incidentFollow.count({ where: { incidentId: other, userId: fan } })).toBe(1);
  });
});

describe("asking a witness", () => {
  it("is answered in public by people who reported it or saw it, and the asker is told", async () => {
    resetLimits();
    const ana = await person("ana");
    const asker = await person("asker");
    const witness = await person("witness");
    const stranger = await person("stranger");
    const first = await report(ana);
    const id = await events.startEvent(ana, first);
    const question = await events.askQuestion(asker, id, "Is the road to the docks closed?");
    await expect(events.answerQuestion(stranger, question, "I think so, yes.")).rejects.toThrow(/who reported it, or said they saw it/);
    await toggleCorroborate(witness, first, 120);
    await events.answerQuestion(witness, question, "Yes, closed at the bridge.");
    await events.answerQuestion(ana, question, "Closed both ways.");
    expect(await told(asker, "QUESTION_ANSWERED")).toBe(2);
    const page = await eventPage(id, null);
    if (!page || "moved" in page) throw new Error("no page");
    expect(page.questions[0].answers.map((answer) => answer.witness)).toEqual(["Saw it, on scene", "Reported it"]);
  });
});

describe("a serious event", () => {
  it("offers 'Mark yourself safe', told to the people they follow who follow them back, seen by those who follow them", async () => {
    resetLimits();
    const ana = await person("ana");
    const checker = await person("checker", { verifierAs: "REVIEWER" });
    const safe = await person("safe");
    const friend = await person("friend");
    const fan = await person("fan");
    await db.follow.createMany({ data: [{ followerId: safe, userId: friend }, { followerId: friend, userId: safe }, { followerId: fan, userId: safe }] });
    const id = await events.startEvent(ana, await report(ana));
    await expect(events.toggleSafe(safe, id)).rejects.toThrow(/serious events/);
    await events.setSerious(checker, id, true);
    expect(await events.toggleSafe(safe, id)).toBe(true);
    expect(await told(friend, "MARKED_SAFE")).toBe(1);
    expect(await told(fan, "MARKED_SAFE")).toBe(0);   // (they follow, but are not followed back)
    const page = await eventPage(id, fan);
    if (!page || "moved" in page) throw new Error("no page");
    expect(page.safe.friends.map((one) => one.username)).toEqual([(await db.user.findUniqueOrThrow({ where: { id: safe } })).username]);
  });

  it("asks nobody to go there: no 'Anyone nearby?', and open requests close when it is called serious", async () => {
    resetLimits();
    const ana = await person("ana");
    const checker = await person("checker", { verifierAs: "REVIEWER" });
    const id = await events.startEvent(ana, await report(ana));
    const request = await events.requestCoverage(ana, id, "Could anyone get pictures from the quay?");
    await events.setSerious(checker, id, true);
    expect((await db.coverageRequest.findUniqueOrThrow({ where: { id: request } })).closedAt).not.toBeNull();
    await expect(events.requestCoverage(ana, id, "Anyone there now?")).rejects.toThrow(/danger/);
  });
});

describe("'Anyone nearby?'", () => {
  it("reaches the people near it who asked to be told, goes on the board, and tells the requester of offers", async () => {
    resetLimits();
    const home = await db.location.create({ data: { slug: "kelby-docks-test", name: "Kelby Docks Test", latitude: 54.0, longitude: -2.0 }, select: { id: true } });
    const near = await db.location.create({ data: { slug: "kelby-hill-test", name: "Kelby Hill Test", latitude: 54.05, longitude: -2.0 }, select: { id: true } });
    const far = await db.location.create({ data: { slug: "far-moor-test", name: "Far Moor Test", latitude: 55.5, longitude: -2.0 }, select: { id: true } });
    const asker = await person("outlet");
    const willing = await person("willing", { coverageAlerts: true, homeLocationId: near.id });
    const unwilling = await person("unwilling", { coverageAlerts: false, homeLocationId: home.id });
    const distant = await person("distant", { coverageAlerts: true, homeLocationId: far.id });
    const id = await events.startEvent(asker, await report(asker, "Kelby Docks Test"));
    const request = await events.requestCoverage(asker, id, "Pictures from the quay, if you are near and it is safe.");
    expect(await told(willing, "COVERAGE_REQUEST")).toBe(1);
    expect(await told(unwilling, "COVERAGE_REQUEST")).toBe(0);
    expect(await told(distant, "COVERAGE_REQUEST")).toBe(0);
    expect((await events.openRequests()).map((one) => one.id)).toContain(request);
    await events.claimCoverage(willing, request);
    await events.claimCoverage(willing, request);
    expect(await told(asker, "COVERAGE_CLAIMED")).toBe(1);
    await events.closeRequest(asker, request);
    expect((await events.openRequests()).map((one) => one.id)).not.toContain(request);
  });

  it("is asked with a question, one way (askAboutEvent): the question alone, or the people nearby too, never for a serious event", async () => {
    resetLimits();
    const place = await db.location.create({ data: { slug: "kelby-quay-test", name: "Kelby Quay Test", latitude: 54.0, longitude: -2.1 }, select: { id: true } });
    const asker = await person("asker_one");
    const willing = await person("willing_one", { coverageAlerts: true, homeLocationId: place.id });
    const id = await events.startEvent(asker, await report(asker, "Kelby Quay Test"));
    await events.askAboutEvent(asker, id, "Is the quay road open again?");
    expect(await told(willing, "COVERAGE_REQUEST")).toBe(0);
    await events.askAboutEvent(asker, id, "Could someone near the quay film the road, if it is safe?", { nearby: true });
    expect(await told(willing, "COVERAGE_REQUEST")).toBe(1);
    expect(await db.incidentQuestion.count({ where: { incidentId: id } })).toBe(2);
    expect(await db.coverageRequest.count({ where: { incidentId: id } })).toBe(1);
    // (a serious one: nothing is asked at all, so that nothing is half done)
    const moderator = await person("moderator_one", { role: "MODERATOR" });
    await events.setSerious(moderator, id, true);
    await expect(events.askAboutEvent(asker, id, "Anyone there?", { nearby: true })).rejects.toThrow(/serious/);
    expect(await db.incidentQuestion.count({ where: { incidentId: id } })).toBe(2);
  });

  it("is not for a new account", async () => {
    const newcomer = await db.user.create({ data: { email: "newcomer@example.test", username: "newcomer" }, select: { id: true } });
    const id = await events.startEvent(newcomer.id, (await createPost(newcomer.id, { type: "REPORT", headline: "Smoke at the docks", body: "Smoke over the docks just now.", place: "Kelby Docks" })).id);
    await expect(events.requestCoverage(newcomer.id, id, "Anyone near the docks?")).rejects.toThrow(/new account/);
  });
});

describe("nearby alerts with a radius", () => {
  it("reach those whose place is within the radius they chose, and not those who chose their place alone", async () => {
    resetLimits();
    await db.location.create({ data: { slug: "radius-here", name: "Radius Here", latitude: 51.0, longitude: 0.0 } });   // (where the report is from)
    const close = await db.location.create({ data: { slug: "radius-close", name: "Radius Close", latitude: 51.06, longitude: 0.0 }, select: { id: true } });   // (about 7 km)
    const wide = await person("wide", { nearbyAlerts: true, nearbyRadiusKm: 10, homeLocationId: close.id });
    const narrow = await person("narrow", { nearbyAlerts: true, nearbyRadiusKm: 5, homeLocationId: close.id });
    const own = await person("own", { nearbyAlerts: true, homeLocationId: close.id });
    const reporter = await person("reporter");
    await tellNearby(await report(reporter, "Radius Here"));
    expect(await told(wide, "NEARBY")).toBe(1);
    expect(await told(narrow, "NEARBY")).toBe(0);
    expect(await told(own, "NEARBY")).toBe(0);
  });
});
