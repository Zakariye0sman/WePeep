// Discovery and integrity (the news app spec, batch 8; docs/features/integrity.md): "Not interested", accounts too new
// for Breaking, events in search, community notes, coordinated posting, the transparency report, the daily briefing and
// the tips. Against a real (temporary) database. People and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { decide } = await import("@/lib/posts/verification");
const { feed, BREAKING_ACCOUNT_HOURS } = await import("@/lib/posts/queries");
const { setNotInterested, resetNotInterested } = await import("@/lib/posts/not-interested");
const { search } = await import("@/lib/search");
const { startEvent } = await import("@/lib/events");
const { addNote, noteShown, notesOn, rateNote, NoteError, NOTE_ACCOUNT_DAYS } = await import("@/lib/posts/community-notes");
const { groupCoordinated, sameLink, sameWords } = await import("@/lib/moderation/campaigns");
const { transparencyReport } = await import("@/lib/site/transparency");
const { briefingFor, briefingOrder, sendBriefings } = await import("@/lib/posts/briefing");
const { LITERACY_TIPS, tipFor } = await import("@/lib/site/literacy");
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

describe("Not interested", () => {
  it("leaves a post out of that reader's feeds alone, until they clear it", async () => {
    resetLimits();
    const ana = await person("ana");
    const reader = await person("reader");
    const other = await person("other");
    const id = await report(ana);
    await setNotInterested(reader, id, true);
    expect((await feed({ tab: "breaking", viewerId: reader })).posts.map((post) => post.id)).not.toContain(id);
    expect((await feed({ tab: "breaking", viewerId: other })).posts.map((post) => post.id)).toContain(id);
    expect(await resetNotInterested(reader)).toBe(1);
    expect((await feed({ tab: "breaking", viewerId: reader })).posts.map((post) => post.id)).toContain(id);
  });
});

describe("Breaking", () => {
  it("does not carry a report from an account made in the last day: it is up everywhere else", async () => {
    resetLimits();
    const fresh = await person("fresh", { createdAt: new Date(Date.now() - (BREAKING_ACCOUNT_HOURS - 1) * 3_600_000) });
    const id = await report(fresh, "Harlow");
    expect((await feed({ tab: "breaking", viewerId: null })).posts.map((post) => post.id)).not.toContain(id);
    expect((await feed({ tab: "breaking", viewerId: fresh })).posts.map((post) => post.id)).toContain(id);   // (theirs, to them)
    expect((await db.post.findUniqueOrThrow({ where: { id } })).removedAt).toBeNull();
  });
});

describe("search", () => {
  it("finds events by their titles", async () => {
    resetLimits();
    const ana = await person("ana");
    const event = await startEvent(ana, await report(ana), "Lighthouse fire at Fenwick");
    expect((await search("lighthouse fire")).events.map((one) => one.id)).toEqual([event]);
    expect((await search("lighthouse", { kind: "people" })).events).toEqual([]);
  });
});

describe("community notes", () => {
  it("are shown once enough others find them helpful, and never change a label", async () => {
    resetLimits();
    const ana = await person("ana");
    const writer = await person("writer");
    const raters = [await person("one"), await person("two"), await person("three"), await person("four")];
    const id = await report(ana);
    const young = await person("young", { createdAt: new Date(Date.now() - (NOTE_ACCOUNT_DAYS - 1) * 86_400_000) });
    await expect(addNote(ana, id, { text: "My own post needs no note." })).rejects.toBeInstanceOf(NoteError);
    await expect(addNote(young, id, { text: "A note from a new account." })).rejects.toBeInstanceOf(NoteError);
    await expect(addNote(writer, id, { text: "A note with a bad source.", sourceUrl: "javascript:alert(1)" })).rejects.toBeInstanceOf(NoteError);
    await addNote(writer, id, { text: "The timetable shows the ferry runs until five.", sourceUrl: "https://ferries.example.test/timetable" });
    const noteId = (await db.communityNote.findFirstOrThrow({ where: { postId: id } })).id;
    await expect(rateNote(writer, noteId, true)).rejects.toBeInstanceOf(NoteError);
    await expect(rateNote(ana, noteId, true)).rejects.toBeInstanceOf(NoteError);
    expect((await notesOn(id, raters[0])).waiting.map((note) => note.id)).toEqual([noteId]);
    expect((await notesOn(id, null)).shown).toEqual([]);
    await rateNote(raters[0], noteId, true);
    await rateNote(raters[1], noteId, true);
    expect((await notesOn(id, raters[0])).waiting).toEqual([]);
    expect((await notesOn(id, null)).shown).toEqual([]);
    await rateNote(raters[2], noteId, true);
    expect((await notesOn(id, null)).shown.map((note) => note.helpful)).toEqual([3]);
    expect((await db.post.findUniqueOrThrow({ where: { id } })).status).toBe("UNVERIFIED");
    await rateNote(raters[3], noteId, false);
    expect(noteShown(3, 1)).toBe(true);
    expect(noteShown(3, 2)).toBe(false);
    // (written again, the ratings of the old words do not carry over)
    await addNote(writer, id, { text: "The timetable changed last week, so this may be right." });
    expect((await notesOn(id, null)).shown).toEqual([]);
  });
});

describe("coordinated posting", () => {
  const row = (id: string, authorId: string, text: string, links: string[] = [], accountAt = new Date("2026-01-01")) => ({ id, authorId, username: authorId, accountAt, text, links });
  const now = new Date("2026-10-30T12:00:00Z");
  it("is the same words or link from several accounts, for moderators to look at", () => {
    expect(sameWords("Breaking!! The DAM has failed, https://x.example/a RUN.")).toBe("breaking the dam has failed run");
    expect(sameLink("https://www.Example.test/story/?utm=1#a")).toBe("example.test/story");
    expect(sameLink("not a link")).toBeNull();
    const text = "The dam at Fenwick has failed and the council is hiding it";
    const found = groupCoordinated([
      row("1", "a", text),
      row("2", "b", `${text.toUpperCase()}!!`, [], new Date("2026-10-29")),
      row("3", "c", text),
      row("4", "d", "Something else altogether that happens to be long enough."),
      row("5", "e", "One", ["https://news.example/story"]),
      row("6", "f", "Two", ["https://www.news.example/story?ref=1"]),
      row("7", "g", "Three", ["https://news.example/story/"]),
    ], now);
    expect(found.map((one) => [one.kind, one.people, one.newAccounts])).toEqual([["words", 3, 1], ["link", 3, 0]]);
  });
  it("is not one account saying the same thing, or a few short words", () => {
    const text = "The dam at Fenwick has failed and the council is hiding it";
    expect(groupCoordinated([row("1", "a", text), row("2", "a", text), row("3", "a", text), row("4", "b", text)], now)).toEqual([]);
    expect(groupCoordinated([row("1", "a", "So sad"), row("2", "b", "So sad"), row("3", "c", "So sad")], now)).toEqual([]);
  });
});

describe("the transparency report", () => {
  it("counts what was decided, with no names", async () => {
    resetLimits();
    const ana = await person("ana");
    const id = await report(ana);
    await db.post.update({ where: { id }, data: { removedAt: new Date(), removalReason: "SPAM" } });
    const hidden = await report(ana);
    await db.post.update({ where: { id: hidden }, data: { removedAt: new Date(), removalReason: "HIDDEN" } });
    await db.complaint.create({ data: { postId: hidden, kind: "PRIVACY", name: "Pat", contact: "pat@example.test", details: "My address is in it.", status: "DONE" } });
    const { month, ever } = await transparencyReport();
    expect(month.removals.SPAM).toBe(1);
    expect(ever.removals.SPAM).toBe(1);
    expect(month.complaints.done).toBe(1);
    expect(JSON.stringify(month)).not.toContain("Pat");
  });
});

describe("the daily briefing", () => {
  it("puts verified reports first, from what the reader follows, and comes once a day at their hour", async () => {
    resetLimits();
    const ana = await person("ana");
    const checker = await person("checker", { verifierAs: "REVIEWER" });
    const reader = await person("reader");
    await db.follow.create({ data: { followerId: reader, userId: ana } });
    const first = await report(ana, "Ashby");
    const second = await report(ana, "Ashby");
    await decide(checker, first, "VERIFIED", "The operator's notice says the same.");
    const { posts, own } = await briefingFor(reader);
    expect(own).toBe(true);
    expect(posts.map((post) => post.id)).toEqual([first, second]);
    expect(briefingOrder(posts).map((post) => post.status)).toEqual(["VERIFIED", "UNVERIFIED"]);

    const stranger = await briefingFor(await person("stranger"));
    expect(stranger.own).toBe(false);
    expect(stranger.posts.every((post) => post.status === "VERIFIED")).toBe(true);

    const at = new Date("2026-10-30T07:30:00Z");
    await db.user.update({ where: { id: reader }, data: { briefingHour: 7, briefingZone: "UTC" } });
    expect(await sendBriefings(new Date("2026-10-30T06:30:00Z"))).toBe(0);
    expect(await sendBriefings(at)).toBe(1);
    expect(await sendBriefings(at)).toBe(0);
    expect(await db.notification.count({ where: { userId: reader, kind: "BRIEFING" } })).toBe(1);
  });
});

describe("the tips", () => {
  it("change with the day, and are the same for everyone on it", () => {
    const day = new Date("2026-10-30T09:00:00Z");
    expect(tipFor(day)).toBe(tipFor(new Date("2026-10-30T20:00:00Z")));
    expect(new Set(LITERACY_TIPS.map((_, at) => tipFor(new Date(day.getTime() + at * 86_400_000)).title)).size).toBe(LITERACY_TIPS.length);
  });
});
