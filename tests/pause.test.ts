// Pausing an account (lib/accounts/pause.ts; the owner's list, 5 November 2026): a break with nothing deleted. While it
// is paused its posts are out of sight (not its replies), it is found by no search for people, and it posts nothing;
// coming back brings back exactly what pausing put away: not a post its author had hidden, nor one a moderator took
// down. Against a real (temporary) database. The people and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost, PostError } = await import("@/lib/posts/create");
const { PAUSED_SAY, pauseAccount, unpauseAccount } = await import("@/lib/accounts/pause");
const { search } = await import("@/lib/search");

let made = 0;
const person = async (name: string) =>
  (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}`, displayName: `${name[0].toUpperCase()}${name.slice(1)}` }, select: { id: true } })).id;
const report = async (author: string, headline: string) => (await createPost(author, { type: "LOCAL_ISSUE", headline, body: `${headline}, on Kelso Street this morning.`, place: "Kelso Street" })).id;
const up = async (id: string) => (await db.post.findUniqueOrThrow({ where: { id }, select: { removedAt: true } })).removedAt === null;

describe("a paused account", () => {
  it("has its posts out of sight, not its replies, is found by nobody, and posts nothing", async () => {
    const fern = await person("fern");
    const other = await person("otto");
    const post = await report(fern, "Streetlights out");
    const theirs = await report(other, "Bins not collected");
    const reply = (await createPost(fern, { type: "DEBATE", body: "Same on our side of the street.", parentId: theirs })).id;
    expect((await search("fern")).people.map((found) => found.id)).toContain(fern);

    expect(await pauseAccount(fern)).toBe(1);
    expect(await up(post)).toBe(false);
    expect(await up(reply)).toBe(true);
    expect((await db.post.findUniqueOrThrow({ where: { id: post }, select: { removalReason: true } })).removalReason).toBe("PAUSED");
    expect((await search("fern")).people.map((found) => found.id)).not.toContain(fern);
    await expect(report(fern, "Another thing")).rejects.toThrow(PostError);
    await expect(report(fern, "Another thing")).rejects.toThrow(PAUSED_SAY);
  });

  it("comes back with what pausing put away, and only that", async () => {
    const gil = await person("gil");
    const shown = await report(gil, "Market moved to Sunday");
    const hidden = await report(gil, "Old notice");
    const takenDown = await report(gil, "Something else");
    await db.post.update({ where: { id: hidden }, data: { removedAt: new Date(), removedById: gil, removalReason: "HIDDEN" } });
    await db.post.update({ where: { id: takenDown }, data: { removedAt: new Date(), removalReason: "SPAM" } });
    await pauseAccount(gil);
    expect(await unpauseAccount(gil)).toBe(1);
    expect(await up(shown)).toBe(true);
    expect(await up(hidden)).toBe(false);
    expect(await up(takenDown)).toBe(false);
    expect((await db.user.findUniqueOrThrow({ where: { id: gil }, select: { pausedAt: true } })).pausedAt).toBeNull();
    // (and it can post again; coming back twice does nothing)
    await expect(report(gil, "Market is on")).resolves.toBeTruthy();
    expect(await unpauseAccount(gil)).toBeNull();
  });
});
