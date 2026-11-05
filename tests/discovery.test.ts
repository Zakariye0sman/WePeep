// Finding things (the owner's list, 15 October 2026): hashtags, what is being reported now, people to follow, and
// narrowing a search. Against a real (temporary) database. The rules that must hold: a tag is a tag (not a web
// address's "#", not a number, not part of a longer tag); "now" is counted in different people over two days, never in
// likes; people suggested are never the reader, someone they follow, muted or blocked, or someone who cannot be found;
// someone reporting near the reader comes first. The people and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { hashtagsIn, tagHref, tagOfAddress } = await import("@/lib/posts/tags");
const { peopleToFollow, postsTagged, trendingNow } = await import("@/lib/search/discovery");
const { search } = await import("@/lib/search");

let made = 0;
const person = async (name: string, extra: Record<string, unknown> = {}) =>
  (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}`, displayName: `${name[0].toUpperCase()}${name.slice(1)}`, ...extra }, select: { id: true } })).id;
const report = (author: string, body: string, place = "Kelso Street") => createPost(author, { type: "LOCAL_ISSUE", headline: body.slice(0, 40), body, place });

describe("a hashtag", () => {
  it("is letters, numbers and underscores after a space or the start, never a web address's or a number", () => {
    expect(hashtagsIn("Water on #MillRoad again, #flood #flood2026 #1 https://example.test/page#top and email#tag")).toEqual(["millroad", "flood", "flood2026"]);
    expect(hashtagsIn("#Überschwemmung in town")).toEqual(["überschwemmung"]);
    expect(tagHref("Flood")).toBe("/tag/flood");
  });

  it("is read from its page's address, and its feed's, the same way (a number alone, or a word too short, is none)", () => {
    expect(tagOfAddress("Flood")).toBe("flood");
    expect(tagOfAddress("%23flood")).toBe("flood");
    expect(tagOfAddress(encodeURIComponent("Überschwemmung"))).toBe("überschwemmung");
    for (const none of ["2026", "a", "two words", "x".repeat(41)]) expect(tagOfAddress(encodeURIComponent(none)), none).toBeNull();
  });

  it("leads to the posts with it, and not to those with a longer tag", async () => {
    const writer = await person("writer");
    const tagged = await report(writer, "The underpass is under water. #flood");
    await report(writer, "Still raining. #flooding");
    const found = await postsTagged("FLOOD", null);
    expect(found.map((post) => post.id)).toEqual([tagged.id]);
  });
});

describe("what is being reported now", () => {
  it("is counted in different people over two days, named once two people have, never in likes", async () => {
    const [a, b, c] = await Promise.all([person("reporter"), person("neighbour"), person("passerby")]);
    await report(a, "Power cut on Quarry Lane. #powercut", "Quarry Lane");
    await report(a, "Still no power. #powercut", "Quarry Lane");
    await report(a, "And again. #powercut", "Quarry Lane");
    let now = await trendingNow();
    expect(now.tags.find((tag) => tag.tag === "powercut")).toBeUndefined();   // (one person, however often)
    await report(b, "No power here either. #powercut", "Quarry Lane");
    now = await trendingNow();
    expect(now.tags.find((tag) => tag.tag === "powercut")).toEqual({ tag: "powercut", people: 2, posts: 4 });
    expect(now.places.find((place) => place.slug === "quarry-lane")).toMatchObject({ people: 2, posts: 4 });
    // older than two days: not now
    const old = await report(c, "Last week's #powercut", "Quarry Lane");
    await db.post.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 3 * 86_400_000) } });
    expect((await trendingNow()).tags.find((tag) => tag.tag === "powercut")?.people).toBe(2);
  });
});

describe("people to follow", () => {
  it("are people who report, never the reader, someone followed, muted, blocked or unfindable; near the reader first", async () => {
    const home = await db.location.upsert({ where: { slug: "harbour-row" }, update: {}, create: { slug: "harbour-row", name: "Harbour Row" }, select: { id: true } });
    const reader = await person("reader", { homeLocationId: home.id });
    const [near, far, followed, muted, blocker, hidden] = await Promise.all([person("near"), person("far"), person("followed"), person("muted"), person("blocker"), person("hidden", { searchable: false })]);
    await report(far, "A far report.", "Elsewhere Lane");
    await report(near, "A report from the harbour.", "Harbour Row");
    for (const who of [followed, muted, blocker, hidden]) await report(who, `A report by ${who}.`, "Harbour Row");
    await db.follow.create({ data: { followerId: reader, userId: followed } });
    await db.mute.create({ data: { muterId: reader, mutedId: muted } });
    await db.block.create({ data: { blockerId: blocker, blockedId: reader } });
    await report(reader, "My own report.", "Harbour Row");
    const suggested = await peopleToFollow(reader, 20);
    const ids = suggested.map((one) => one.id);
    expect(ids).toContain(near);
    expect(ids).toContain(far);
    for (const never of [reader, followed, muted, blocker, hidden]) expect(ids).not.toContain(never);
    expect(suggested[0]).toMatchObject({ id: near, near: true });
  });
});

describe("narrowing a search", () => {
  it("looks among posts, people or places, and posts from the past day, week or month", async () => {
    const writer = await person("narrowing");
    const fresh = await report(writer, "The narrowing bridge reopened today.", "Narrowing Bridge");
    const old = await report(writer, "The narrowing bridge closed last spring.", "Narrowing Bridge");
    await db.post.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 40 * 86_400_000) } });
    const everything = await search("narrowing");
    expect(everything.posts.map((post) => post.id).sort()).toEqual([fresh.id, old.id].sort());
    expect(everything.places.length).toBe(1);
    expect((await search("narrowing", { when: "month" })).posts.map((post) => post.id)).toEqual([fresh.id]);
    const people = await search("narrowing", { kind: "people" });
    expect([people.posts.length, people.places.length, people.people.length]).toEqual([0, 0, 1]);
    expect((await search("narrowing", { kind: "places" })).posts).toEqual([]);
  });
});
