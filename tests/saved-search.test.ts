// Saved searches (lib/search/saved.ts; the owner's list, 5 November 2026: "Keyword & place alerts"): a new post the
// search would find is told of, with the search's words; one kept to a place only from there; never one's own post, a
// reply, or a post by an account made today; once per post, and a few a day at most. Against a real (temporary)
// database. The people and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { SAVED_SEARCHES_MAX, SEARCH_ALERTS_PER_DAY, SEARCH_JOB, SavedSearchError, matches, removeSavedSearch, saveSearch, savedSearchesOf, searchWords, tellSearches } = await import("@/lib/search/saved");

const DAY = 86_400_000;
let made = 0;
/** Someone, here for a while unless `today`. */
const person = async (name: string, today = false) =>
  (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}`, displayName: name, ...(today ? {} : { createdAt: new Date(Date.now() - 3 * DAY) }) }, select: { id: true } })).id;
const report = async (author: string, headline: string, body: string, place = "Kelso Street") => (await createPost(author, { type: "LOCAL_ISSUE", headline, body, place })).id;
const told = (userId: string) => db.notification.findMany({ where: { userId, kind: "SEARCH_ALERT" }, select: { postId: true, detail: true, actorId: true } });

describe("a saved search", () => {
  it("is kept as the search reads it, and finds a post with every word anywhere in it", () => {
    expect(searchWords("  Burst   WATER main ")).toBe("burst water main");
    expect(matches("water main", { headline: "Main road shut", body: "Water everywhere." })).toBe(true);
    expect(matches("water main", { headline: "Main road shut", body: "Dry as a bone." })).toBe(false);
  });

  it("needs a real word, is kept once, and only so many", async () => {
    const hana = await person("hana");
    await expect(saveSearch(hana, "a b")).rejects.toThrow(SavedSearchError);
    await expect(saveSearch(hana, "flood", true)).rejects.toThrow("Choose your place");
    await saveSearch(hana, "Flood");
    await saveSearch(hana, "flood");
    expect((await savedSearchesOf(hana)).map((one) => one.words)).toEqual(["flood"]);
    for (let n = 1; n < SAVED_SEARCHES_MAX; n += 1) await saveSearch(hana, `word${n}`);
    await expect(saveSearch(hana, "one more")).rejects.toThrow(`You can keep ${SAVED_SEARCHES_MAX} searches`);
    const [first] = await savedSearchesOf(hana);
    await removeSavedSearch(hana, first.id);
    expect(await savedSearchesOf(hana)).toHaveLength(SAVED_SEARCHES_MAX - 1);
  });

  it("tells of a new post it finds, with its words, once, and never of one's own, a reply, or a new account's", async () => {
    const ivo = await person("ivo");
    const writer = await person("writer");
    await saveSearch(ivo, "burst main");
    await saveSearch(ivo, "water");
    const found = await report(writer, "Burst water main", "The main burst on Kelso Street; water up to the kerb.");
    expect(await db.job.count({ where: { type: SEARCH_JOB, dedupeKey: found } })).toBe(1);   // (queued as it is posted)
    expect(await tellSearches(found)).toBe(1);
    const notes = await told(ivo);
    expect(notes).toHaveLength(1);   // (one, however many of their searches find it)
    expect(notes[0]).toMatchObject({ postId: found, actorId: writer });
    expect(["burst main", "water"]).toContain(notes[0].detail);
    const other = await report(writer, "Bins not collected", "Third week now.");
    expect(await tellSearches(other)).toBe(0);
    const own = await report(ivo, "Water in the cellar", "Since this morning.");
    expect(await tellSearches(own)).toBe(0);
    const reply = (await createPost(writer, { type: "DEBATE", body: "More water here.", parentId: found })).id;
    expect(await tellSearches(reply)).toBe(0);
    const newcomer = await person("newcomer", true);
    expect(await tellSearches(await report(newcomer, "Water again", "It is back."))).toBe(0);
    expect(await told(ivo)).toHaveLength(1);
  });

  it("kept to one's place, tells only of posts from there; and says nobody's name for an anonymous post", async () => {
    const jo = await person("jo");
    const writer = await person("writer");
    const here = await report(writer, "Power cut", "Power cut on Kelso Street.");
    const kelso = (await db.post.findUniqueOrThrow({ where: { id: here }, select: { locationId: true } })).locationId;
    await db.user.update({ where: { id: jo }, data: { homeLocationId: kelso } });
    await saveSearch(jo, "power", true);
    const elsewhere = await report(writer, "Power cut", "Power cut on Mill Road.", "Mill Road");
    expect(await tellSearches(elsewhere)).toBe(0);
    const again = await report(writer, "Power back", "Power is back on Kelso Street.");
    await db.post.update({ where: { id: again }, data: { anonymous: true } });
    expect(await tellSearches(again)).toBe(1);
    expect(await told(jo)).toEqual([{ postId: again, detail: "power", actorId: null }]);
  });

  it("tells a few a day at most", async () => {
    const kim = await person("kim");
    const writer = await person("writer");
    await saveSearch(kim, "pothole");
    for (let n = 0; n <= SEARCH_ALERTS_PER_DAY; n += 1) await tellSearches(await report(writer, `Pothole number ${n}`, `Pothole ${n} on Kelso Street.`));
    expect(await told(kim)).toHaveLength(SEARCH_ALERTS_PER_DAY);
  });
});
