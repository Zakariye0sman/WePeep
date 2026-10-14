// Setting up after joining: the order of the steps, what is offered to follow (only what is really on the site), and
// what is saved. Against a real (temporary) database. The people and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

withTestDatabase();
const { db } = await import("@/lib/db");
const { afterStep, finishOnboarding, followChosen, stepHref, suggestionsToFollow } = await import("@/lib/onboarding");
const { newsTopicsOf, setNewsTopics } = await import("@/lib/interests");

let made = 0;
const person = async (name: string) => (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}` }, select: { id: true } })).id;

describe("the steps", () => {
  it("go name, profile, topics, place, follow, then the closing page, carrying where the person was going", () => {
    expect(afterStep("name", "/")).toBe("/welcome/profile");
    expect(stepHref("profile", "/news")).toBe("/welcome/profile?next=%2Fnews");
    expect(afterStep("profile", "/news")).toBe("/welcome/topics?next=%2Fnews");
    expect(afterStep("topics", "/")).toBe("/welcome/place");
    expect(afterStep("place", "/")).toBe("/welcome/follow");
    expect(afterStep("follow", "/news")).toBe("/welcome/done?next=%2Fnews");
  });

  it("are finished once: finishing again keeps the first time", async () => {
    const id = await person("finisher");
    await finishOnboarding(id);
    const first = (await db.user.findUniqueOrThrow({ where: { id } })).onboardedAt;
    expect(first).toBeInstanceOf(Date);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await finishOnboarding(id);
    expect((await db.user.findUniqueOrThrow({ where: { id } })).onboardedAt).toEqual(first);
  });
});

describe("what is offered to follow", () => {
  it("is nothing on a site where nothing has been posted", async () => {
    expect(await suggestionsToFollow(await person("first_joiner"))).toEqual({ places: [], people: [] });
  });

  it("is the places and reporters with posts, most active first, never the person themselves or what was taken down", async () => {
    const newcomer = await person("newcomer");
    const [busy, quiet, removedOnly] = [await person("busy_reporter"), await person("quiet_reporter"), await person("removed_reporter")];
    const vale = await db.location.create({ data: { slug: "ashby-vale", name: "Ashby Vale", region: "Wold County" } });
    const quay = await db.location.create({ data: { slug: "old-quay", name: "Old Quay" } });
    await db.location.create({ data: { slug: "empty-place", name: "Empty Place" } });
    const post = (authorId: string, extra: Record<string, unknown> = {}) => db.post.create({ data: { type: "REPORT", authorId, body: "A report.", ...extra } });
    const first = await post(busy, { locationId: vale.id });
    await post(busy, { locationId: vale.id });
    await post(quiet, { locationId: quay.id });
    await post(quiet, { parentId: first.id });   // a reply: not counted
    await post(removedOnly, { removedAt: new Date() });
    await post(newcomer, { locationId: quay.id });

    const offered = await suggestionsToFollow(newcomer);
    expect(offered.places.map((place) => [place.name, place.detail])).toEqual([["Ashby Vale", "Wold County · 2 posts"], ["Old Quay", "2 posts"]]);
    expect(offered.people.map((someone) => [someone.name.split("_")[0], someone.detail])).toEqual([["@busy", "2 posts"], ["@quiet", "1 post"]]);
    expect([...offered.places, ...offered.people].every((item) => !item.following)).toBe(true);

    // following what was ticked: once, never yourself or something that does not exist, and the reporter is told
    const added = await followChosen(newcomer, { locationIds: [vale.id, vale.id, "no-such-place"], userIds: [busy, newcomer] });
    expect(added).toBe(2);
    expect(await followChosen(newcomer, { locationIds: [vale.id], userIds: [busy] })).toBe(0);
    expect(await db.follow.count({ where: { followerId: newcomer } })).toBe(2);
    expect(await db.notification.count({ where: { userId: busy, kind: "FOLLOW", actorId: newcomer } })).toBe(1);

    const again = await suggestionsToFollow(newcomer);
    expect(again.places.find((place) => place.id === vale.id)?.following).toBe(true);
    expect(again.places.find((place) => place.id === quay.id)?.following).toBe(false);
    expect(again.people.find((someone) => someone.id === busy)?.following).toBe(true);
  });
});

describe("the news topics a person chooses", () => {
  it("are kept, changed and cleared; only the page's own topics, in its order; and they follow nobody", async () => {
    const id = await person("reader");
    expect(await newsTopicsOf(id)).toEqual([]);
    await setNewsTopics(id, ["sports", "science", "not-a-topic", "top"]);
    expect(await newsTopicsOf(id)).toEqual(["science", "sports"]);
    await setNewsTopics(id, ["health"]);
    expect(await newsTopicsOf(id)).toEqual(["health"]);
    // (another person's choice is their own, and the same topic row serves both)
    const other = await person("other");
    await setNewsTopics(other, ["health", "world"]);
    expect(await newsTopicsOf(id)).toEqual(["health"]);
    expect(await db.topic.count({ where: { slug: "news-health" } })).toBe(1);
    // following a topic is not following a person or a place
    expect(await db.follow.count({ where: { followerId: id, OR: [{ userId: { not: null } }, { locationId: { not: null } }] } })).toBe(0);
    await setNewsTopics(id, []);
    expect(await newsTopicsOf(id)).toEqual([]);
    expect(await newsTopicsOf(other)).toEqual(["world", "health"]);   // (in the News page's own order)
  });
});
