// Setting up after joining: the order of the steps (name, place, topics since 5 November 2026), and what is saved. Against a real (temporary) database. The people and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { afterStep, finishOnboarding, stepHref } = await import("@/lib/accounts/onboarding");
const { genreTopicId, genresOf, setGenres } = await import("@/lib/accounts/interests");
const { FOLLOWING, FOR_YOU, sectionAfter, sectionsFor } = await import("@/lib/clips/genres");

let made = 0;
const person = async (name: string) => (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}` }, select: { id: true } })).id;

describe("the steps", () => {
  it("go name, place, topics, then the closing page, carrying where the person was going", () => {
    expect(afterStep("name", "/")).toBe("/welcome/place");
    expect(stepHref("place", "/news")).toBe("/welcome/place?next=%2Fnews");
    expect(afterStep("place", "/news")).toBe("/welcome/topics?next=%2Fnews");
    expect(afterStep("topics", "/news")).toBe("/welcome/done?next=%2Fnews");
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

describe("the genres of short video a person chooses", () => {
  it("are kept, changed and cleared; only the list's own genres, in its order; and they follow nobody", async () => {
    const id = await person("watcher");
    expect(await genresOf(id)).toEqual([]);
    await setGenres(id, ["sports", "science", "not-a-genre", "foryou"]);
    expect(await genresOf(id)).toEqual(["science", "sports"]);
    await setGenres(id, ["health", "local"]);
    expect(await genresOf(id)).toEqual(["local", "health"]);
    // (another person's choice is their own, and the same topic row serves both)
    const other = await person("other");
    await setGenres(other, ["health", "world"]);
    expect(await genresOf(id)).toEqual(["local", "health"]);
    expect(await db.topic.count({ where: { slug: "genre-health" } })).toBe(1);
    // following a genre is not following a person or a place
    expect(await db.follow.count({ where: { followerId: id, OR: [{ userId: { not: null } }, { locationId: { not: null } }] } })).toBe(0);
    await setGenres(id, []);
    expect(await genresOf(id)).toEqual([]);
    expect(await genresOf(other)).toEqual(["world", "health"]);   // (in the list's own order)
  });

  it("give a clip its genre (never Local, which comes from its place), one row each", async () => {
    const health = await genreTopicId("health");
    expect(health).toBeTruthy();
    expect(await genreTopicId("health")).toBe(health);
    expect([await genreTopicId("local"), await genreTopicId("nothing"), await genreTopicId(null)]).toEqual([null, null, null]);
  });

  it("make the clips' feeds: For you, Following, then the chosen genres (all of them, if none), round and round", () => {
    expect(sectionsFor(["sports", "local"]).map((one) => one.id)).toEqual([FOR_YOU, FOLLOWING, "local", "sports"]);
    expect(sectionsFor([]).length).toBe(12);   // (two, and every genre)
    const three = sectionsFor(["world"]);
    expect([sectionAfter(three, 2, 1), sectionAfter(three, 0, -1), sectionAfter(three, 1, 5)]).toEqual([0, 2, 0]);
  });
});
