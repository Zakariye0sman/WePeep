// A whole thread written before it is posted (lib/posts/create.ts; the owner, 5 November 2026, as X, Threads and
// Bluesky have it): the post, then each part after the one before, as its author adding to their own thread would;
// sent twice, kept once; never on a reply; never two parts the same. Against a real (temporary) database. The people
// and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost, PostError } = await import("@/lib/posts/create");
const { THREAD_PARTS_MAX } = await import("@/lib/posts/input");

let made = 0;
const person = async (name: string) => (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}` }, select: { id: true } })).id;
const post = (extra: Record<string, unknown>) => ({ type: "LOCAL_ISSUE", headline: "Flooding on Kelso Street", body: "Water is over the kerb on Kelso Street.", place: "Kelso Street", ...extra });

describe("a thread written at once", () => {
  it("posts each part after the one before, as the author's own thread", async () => {
    const writer = await person("writer");
    const first = await createPost(writer, post({ parts: ["It reached the school gates by nine.", "The council has closed the road."] }), { clientId: "thread-1" });
    const parts = await db.post.findMany({ where: { rootId: first.id }, orderBy: { createdAt: "asc" }, select: { id: true, parentId: true, body: true, authorId: true } });
    expect(parts.map((part) => part.body)).toEqual(["It reached the school gates by nine.", "The council has closed the road."]);
    expect(parts[0].parentId).toBe(first.id);
    expect(parts[1].parentId).toBe(parts[0].id);
    expect(parts.every((part) => part.authorId === writer)).toBe(true);
    expect((await db.post.findUniqueOrThrow({ where: { id: first.id }, select: { threadParts: true } })).threadParts).toBe(2);
    // (sent again, as a phone with a poor connection may: nothing more is made)
    await createPost(writer, post({ parts: ["It reached the school gates by nine.", "The council has closed the road."] }), { clientId: "thread-1" });
    expect(await db.post.count({ where: { authorId: writer } })).toBe(3);
  });

  it("is never two parts the same, never more than so many, and never on a reply", async () => {
    const writer = await person("writer");
    await expect(createPost(writer, post({ parts: ["Same words.", "Same words."] }))).rejects.toThrow("Two parts of the thread say the same thing.");
    await expect(createPost(writer, post({ parts: Array.from({ length: THREAD_PARTS_MAX + 1 }, (_, n) => `Part ${n}.`) }))).rejects.toThrow(PostError);
    const first = await createPost(writer, post({ headline: "Power cut", body: "The lights are out on Mill Road." }));
    await expect(createPost(writer, { type: "DEBATE", body: "Still out.", parentId: first.id, parts: ["And now?"] })).rejects.toThrow("A thread starts with a post of its own.");
  });
});
