// Search's suggestions while typing (lib/search/suggest.ts; the owner, 5 November 2026): people by username or name,
// places by name, a tag for "#..."; never someone out of the search for people, paused, or blocked either way; nothing
// for a single letter. Against a real (temporary) database. The people and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { suggestionsFor } = await import("@/lib/search/suggest");

let made = 0;
const person = async (username: string, extra: Record<string, unknown> = {}) =>
  (await db.user.create({ data: { email: `${username}-${(made += 1)}@example.test`, username, ...extra }, select: { id: true } })).id;

describe("search suggestions", () => {
  it("are people by username or name, and places, from two letters", async () => {
    await person("ansel_k", { displayName: "Ansel Kim" });
    await person("bo_reports", { displayName: "Anna Bo" });
    await person("andrea_hidden", { searchable: false });
    await person("anika_paused", { pausedAt: new Date() });
    await db.location.create({ data: { name: "Anoka", slug: "anoka" } });
    expect((await suggestionsFor("a", null)).people).toEqual([]);
    const found = await suggestionsFor("an", null);
    expect(found.people.map((one) => one.username).sort()).toEqual(["ansel_k", "bo_reports"]);
    expect(found.places).toEqual([expect.objectContaining({ slug: "anoka", name: "Anoka" })]);
    expect((await suggestionsFor("@ans", null)).places).toEqual([]);   // (a handle: people only)
  });

  it("leave out whoever blocked the reader, or whom they blocked; and give a tag for #", async () => {
    const reader = await person("reader_one");
    const blocker = await person("anton_blocks");
    await db.block.create({ data: { blockerId: blocker, blockedId: reader } });
    expect((await suggestionsFor("anton", reader)).people).toEqual([]);
    expect((await suggestionsFor("anton", null)).people.map((one) => one.username)).toEqual(["anton_blocks"]);
    expect((await suggestionsFor("#Flood", null)).tag).toBe("flood");
    expect((await suggestionsFor("#x", null)).tag).toBeNull();
  });
});
