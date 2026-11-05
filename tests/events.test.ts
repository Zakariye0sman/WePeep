// Gatherings (the owner's list, 15 October 2026: "Events with RSVP"; gatherings since 5 November 2026), against a real (temporary) database. The rules that
// must hold: an event is announced before it happens, within a year, lasting a week at most, in a post of one's own;
// going or interested, one answer each, taken back by choosing again, never across a block, never once over; counts
// shown, never who; whoever is going is reminded an hour before, once; a calendar file says when and where. The people
// and places are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost, PostError } = await import("@/lib/posts/create");
const { EVENT_REMINDER_JOB, EventError, answerEvent, eventFor, icsFor, remindEvent, upcomingIn } = await import("@/lib/posts/events");
const { notificationsFor } = await import("@/lib/notifications");
const { whenWords } = await import("@/lib/posts/event-rules");

let made = 0;
const person = async (name: string) => (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}`, displayName: `${name[0].toUpperCase()}${name.slice(1)}` }, select: { id: true } })).id;
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000);
let told = 0;
// (each announcement in words of its own: the same words three times are refused as spam, lib/moderation/spam.ts)
const announce = (author: string, event: Record<string, unknown>) => createPost(author, { type: "LOCAL_ISSUE", headline: `Flood meeting ${(told += 1)}`, body: `Meeting number ${told} about the flood defences.`, place: "Harbour Row", event });
const eventOf = async (postId: string) => (await db.event.findUniqueOrThrow({ where: { postId }, select: { id: true } })).id;

let host: string, ana: string, ben: string;
beforeAll(async () => {
  [host, ana, ben] = await Promise.all([person("host"), person("ana"), person("ben")]);
});

describe("a gathering", () => {
  it("is announced before it happens, within a year, lasting a week at most, and its reminder queued for an hour before", async () => {
    const made = await announce(host, { startsAt: inHours(48), endsAt: inHours(50), place: "The town hall" });
    const id = await eventOf(made.id);
    const job = await db.job.findFirstOrThrow({ where: { type: EVENT_REMINDER_JOB, dedupeKey: id } });
    expect(Math.round((job.runAt.getTime() - Date.now()) / 3_600_000)).toBe(47);
    for (const bad of [{ startsAt: inHours(-2), place: "x" }, { startsAt: inHours(24 * 400), place: "x" }, { startsAt: inHours(5), endsAt: inHours(4), place: "x" }, { startsAt: inHours(5), endsAt: inHours(5 + 24 * 8), place: "x" }, { startsAt: inHours(5), place: "" }, { startsAt: "not a time", place: "x" }]) {
      await expect(announce(host, bad), JSON.stringify(bad)).rejects.toBeInstanceOf(PostError);
    }
    expect((await upcomingIn((await db.location.findUniqueOrThrow({ where: { slug: "harbour-row" } })).id)).map((event) => event.id)).toContain(id);
  });

  it("is answered going or interested, one each, taken back, never across a block or once over; counts only", async () => {
    const made = await announce(host, { startsAt: inHours(30), place: "Harbour Row slipway" });
    const id = await eventOf(made.id);
    expect(await answerEvent(ana, id, "going")).toMatchObject({ going: 1, interested: 0, mine: "going" });
    expect(await answerEvent(ana, id, "interested")).toMatchObject({ going: 0, interested: 1, mine: "interested" });
    expect(await answerEvent(ana, id, "none")).toMatchObject({ going: 0, interested: 0, mine: null });
    await answerEvent(ben, id, "going");
    const seen = await eventFor(id, null);
    expect(seen).toMatchObject({ going: 1, mine: null, over: false });
    expect(JSON.stringify(seen)).not.toContain(ben);
    await db.block.create({ data: { blockerId: host, blockedId: ana } });
    await expect(answerEvent(ana, id, "going")).rejects.toBeInstanceOf(EventError);
    await db.block.deleteMany({ where: { blockerId: host, blockedId: ana } });
    await db.event.update({ where: { id }, data: { startsAt: inHours(-30), endsAt: inHours(-28) } });
    await expect(answerEvent(ana, id, "going")).rejects.toThrow("This gathering is over.");
  });

  it("reminds whoever is going, once, an hour before", async () => {
    const made = await announce(host, { startsAt: inHours(0.9), place: "The library" });
    const id = await eventOf(made.id);
    await answerEvent(ana, id, "going");
    await answerEvent(ben, id, "interested");
    expect(await remindEvent(id)).toBe(1);
    expect(await remindEvent(id)).toBe(0);   // (once)
    const told = (await notificationsFor(ana)).filter((note) => note.kind === "EVENT_SOON");
    expect(told[0]).toMatchObject({ text: "A gathering you are going to starts within the hour", href: `/post/${made.id}` });
    expect((await notificationsFor(ben)).filter((note) => note.kind === "EVENT_SOON")).toHaveLength(0);
  });

  it("goes into a calendar with when and where", async () => {
    const made = await announce(host, { startsAt: "2027-03-04T18:00:00Z", endsAt: "2027-03-04T20:00:00Z", place: "Town hall, Mill Road" });
    const ics = (await icsFor(await eventOf(made.id), new URL("https://prosophic.example")))!;
    expect(ics).toContain("DTSTART:20270304T180000Z");
    expect(ics).toContain("DTEND:20270304T200000Z");
    expect(ics).toContain("LOCATION:Town hall\\, Mill Road");
    expect(ics).toContain(`URL:https://prosophic.example/post/${made.id}`);
    expect(whenWords("2027-03-04T18:00:00Z", "2027-03-04T20:00:00Z", "en-GB")).toMatch(/4 Mar/);
  });
});
