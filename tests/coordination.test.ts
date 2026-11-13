// Accounts confirming reports together (lib/moderation/coordination.ts; the owner, 12 November 2026: "detection of
// groups confirming together"): found for moderators to look at, nothing done to anyone, no score changed. The pure parts
// with made-up confirmations; the whole against a real (temporary) database. People are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { confirmingTogether, groupsOf, pairsTogether, SHARED_POSTS } = await import("@/lib/moderation/coordination");

const MINUTE = 60_000;
const at = (minutes: number) => new Date(Date.UTC(2026, 10, 12, 9) + minutes * MINUTE);

describe("accounts confirming together", () => {
  it("are pairs who confirmed the same reports minutes apart, three times or more; once is friends at the same event", () => {
    const said = [
      // (a ring of three, on three reports, minutes apart)
      ...["p1", "p2", "p3"].flatMap((postId, index) => ["ana", "ben", "cat"].map((userId, order) => ({ userId, postId, createdAt: at(index * 60 + order * 2) }))),
      // (someone who confirmed one of them too, an hour later; and two who were at one event together)
      { userId: "dee", postId: "p1", createdAt: at(90) },
      { userId: "eve", postId: "p4", createdAt: at(0) },
      { userId: "fay", postId: "p4", createdAt: at(1) },
    ];
    const pairs = pairsTogether(said);
    expect([...pairs.get("ana ben")!]).toEqual(["p1", "p2", "p3"]);
    expect(pairs.has("ana dee")).toBe(false);
    expect([...pairs.get("eve fay")!]).toEqual(["p4"]);
    const groups = groupsOf(pairs);
    expect(groups).toHaveLength(1);
    expect(groups[0].members.sort()).toEqual(["ana", "ben", "cat"]);
    expect(groups[0].posts.sort()).toEqual(["p1", "p2", "p3"]);
    expect(SHARED_POSTS).toBe(3);
  });

  it("are listed for moderators from what was really confirmed, and change nothing", async () => {
    const people = await Promise.all(["ring_a", "ring_b", "ring_c"].map((username) => db.user.create({ data: { email: `${username}@example.test`, username }, select: { id: true } })));
    const author = await db.user.create({ data: { email: "author_c@example.test", username: "author_c" }, select: { id: true } });
    const posts = await Promise.all([1, 2, 3].map((n) => db.post.create({ data: { type: "REPORT", authorId: author.id, body: `Report ${n} from Wexmoor.` }, select: { id: true } })));
    const now = new Date();
    for (const [index, post] of posts.entries()) {
      for (const [order, person] of people.entries()) {
        await db.vote.create({ data: { userId: person.id, kind: "CORROBORATE", postId: post.id, createdAt: new Date(now.getTime() - (index * 60 + order) * MINUTE) } });
      }
    }
    const before = await db.vote.count();
    const found = await confirmingTogether(now);
    expect(found).toHaveLength(1);
    expect(found[0].members.map((person) => person.username).sort()).toEqual(["ring_a", "ring_b", "ring_c"]);
    expect(found[0].posts).toHaveLength(3);
    expect(await db.vote.count()).toBe(before);
  });
});
