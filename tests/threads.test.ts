// Threads (lib/posts/threads.ts), against a real (temporary) database. What must hold: a thread is a post and its
// author's replies to it and to those; anyone else's reply, and the author's answers to it, are the discussion; the
// count kept on the post follows parts added, deleted, taken down and put back; a part is read in its thread; a card
// counts the discussion without the thread's parts. The people and posts are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { deletePost } = await import("@/lib/posts/manage");
const { restorePost, takeDown } = await import("@/lib/moderation");
const { partsOf, placeInThread } = await import("@/lib/posts/threads");
const { cardSelect } = await import("@/lib/posts/queries");
const { resetLimits } = await import("@/lib/moderation/limits");

const person = async (name: string, role: "USER" | "MODERATOR" = "USER") => db.user.create({ data: { email: `${name}@example.test`, username: name, role }, select: { id: true, role: true } });
const reply = async (authorId: string, body: string, parentId: string) => (await createPost(authorId, { type: "DEBATE", body, parentId })).id;
const counted = async (id: string) => (await db.post.findUniqueOrThrow({ where: { id }, select: { threadParts: true } })).threadParts;
const partIds = async (rootId: string, authorId: string) =>
  partsOf({ id: rootId, authorId }, await db.post.findMany({ where: { rootId }, select: { id: true, parentId: true, authorId: true, createdAt: true, removedAt: true } })).map((part) => part.id);

let reporter = "";
let neighbour = "";
let root = "";
const ids: Record<string, string> = {};
beforeAll(async () => {
  resetLimits();
  reporter = (await person("river_reporter")).id;
  neighbour = (await person("near_neighbour")).id;
  root = (await createPost(reporter, { type: "REPORT", headline: "Water over the towpath", body: "The canal is over the towpath by the lock." })).id;
});

describe("threads", () => {
  it("are the author's replies to their post and to those, never anyone else's, nor the author's answers to them", async () => {
    ids.second = await reply(reporter, "Update: the lock keeper has closed the gates.", root);
    ids.question = await reply(neighbour, "Is the footbridge still open?", root);
    ids.answer = await reply(reporter, "Yes, the footbridge is open.", ids.question);
    ids.third = await reply(reporter, "Update: the water is going down.", ids.second);
    ids.afterAnswer = await reply(reporter, "And the cafe beside it is open too.", ids.answer);
    expect(await counted(root)).toBe(2);
    expect(await partIds(root, reporter)).toEqual([ids.second, ids.third]);
    expect(await counted(ids.second)).toBe(0);   // (a reply has no thread of its own)
  });

  it("are read in their thread, at their place", async () => {
    const placed = async (id: string) => placeInThread(await db.post.findUniqueOrThrow({ where: { id }, select: { id: true, authorId: true, rootId: true } }));
    expect(await placed(ids.third)).toBe(`/post/${root}#post-${ids.third}`);
    expect(await placed(ids.answer)).toBeNull();
    expect(await placed(ids.question)).toBeNull();
    expect(await placed(root)).toBeNull();
  });

  it("are counted again when a part is taken down, put back or deleted", async () => {
    const moderator = await person("lock_moderator", "MODERATOR");
    await takeDown(moderator, { postId: ids.third, kind: "SPAM", resolution: "Posted to sell something, not to report on the canal." });
    expect(await counted(root)).toBe(1);
    await restorePost(moderator, { postId: ids.third, resolution: "It was an update after all, so it is back up." });
    expect(await counted(root)).toBe(2);
    await deletePost(reporter, ids.second);   // (the third hangs from it: it stays, empty, and still links the thread)
    expect(await counted(root)).toBe(1);
    expect(await partIds(root, reporter)).toEqual([ids.second, ids.third]);
    await deletePost(reporter, ids.third);   // (nothing under it: gone)
    expect(await counted(root)).toBe(0);
  });

  it("leave a card counting the discussion without them", async () => {
    await reply(reporter, "Update: the towpath is open again.", root);
    const card = await db.post.findUniqueOrThrow({ where: { id: root }, select: cardSelect });
    expect(card.threadParts).toBe(1);
    expect(card._count.thread - card.threadParts).toBe(3);   // (the question, its answer, and the line after the answer)
  });
});
