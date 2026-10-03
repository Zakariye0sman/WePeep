// Setting up after joining: the order of the steps, what is offered to follow (only what is really on the site), and
// what is saved. Against a real (temporary) database. The people, places and topics are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

withTestDatabase();
const { db } = await import("@/lib/db");
const { afterStep, finishOnboarding, followChosen, stepHref, suggestionsToFollow } = await import("@/lib/onboarding");

let made = 0;
const person = async (name: string) => (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}` }, select: { id: true } })).id;

describe("the steps", () => {
  it("go name, place, how it works, staying safe, follow, then the closing page, carrying where the person was going", () => {
    expect(stepHref("place", "/")).toBe("/welcome/place");
    expect(stepHref("place", "/news")).toBe("/welcome/place?next=%2Fnews");
    expect(afterStep("place", "/news")).toBe("/welcome/how?next=%2Fnews");
    expect(afterStep("how", "/")).toBe("/welcome/safety");
    expect(afterStep("safety", "/")).toBe("/welcome/follow");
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
    expect(await suggestionsToFollow(await person("first_joiner"))).toEqual({ topics: [], places: [], people: [] });
  });

  it("is the topics, places and reporters with posts, most active first, never the person themselves or what was taken down", async () => {
    const newcomer = await person("newcomer");
    const [busy, quiet, removedOnly] = [await person("busy_reporter"), await person("quiet_reporter"), await person("removed_reporter")];
    const vale = await db.location.create({ data: { slug: "ashby-vale", name: "Ashby Vale", region: "Wold County" } });
    const quay = await db.location.create({ data: { slug: "old-quay", name: "Old Quay" } });
    const transport = await db.topic.create({ data: { slug: "transport", name: "Transport" } });
    await db.location.create({ data: { slug: "empty-place", name: "Empty Place" } });
    await db.topic.create({ data: { slug: "empty-topic", name: "Empty topic" } });
    const post = (authorId: string, extra: Record<string, unknown> = {}) => db.post.create({ data: { type: "REPORT", authorId, body: "A report.", ...extra } });
    const first = await post(busy, { locationId: vale.id, topicId: transport.id });
    await post(busy, { locationId: vale.id });
    await post(quiet, { locationId: quay.id });
    await post(quiet, { parentId: first.id });   // a reply: not counted
    await post(removedOnly, { removedAt: new Date() });
    await post(newcomer, { locationId: quay.id });

    const offered = await suggestionsToFollow(newcomer);
    expect(offered.topics.map((topic) => [topic.name, topic.detail])).toEqual([["Transport", "1 post"]]);
    expect(offered.places.map((place) => [place.name, place.detail])).toEqual([["Ashby Vale", "Wold County · 2 posts"], ["Old Quay", "2 posts"]]);
    expect(offered.people.map((someone) => [someone.name.split("_")[0], someone.detail])).toEqual([["@busy", "2 posts"], ["@quiet", "1 post"]]);
    expect([...offered.topics, ...offered.places, ...offered.people].every((item) => !item.following)).toBe(true);

    // following what was ticked: once, never yourself or something that does not exist, and the reporter is told
    const added = await followChosen(newcomer, { topicIds: [transport.id, transport.id], locationIds: [vale.id, "no-such-place"], userIds: [busy, newcomer] });
    expect(added).toBe(3);
    expect(await followChosen(newcomer, { topicIds: [transport.id], locationIds: [vale.id], userIds: [busy] })).toBe(0);
    expect(await db.follow.count({ where: { followerId: newcomer } })).toBe(3);
    expect(await db.notification.count({ where: { userId: busy, kind: "FOLLOW", actorId: newcomer } })).toBe(1);

    const again = await suggestionsToFollow(newcomer);
    expect(again.places.find((place) => place.id === vale.id)?.following).toBe(true);
    expect(again.places.find((place) => place.id === quay.id)?.following).toBe(false);
    expect(again.people.find((someone) => someone.id === busy)?.following).toBe(true);
  });
});
