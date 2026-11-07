// What was tapped or written with no connection, done later (the owner, 7 November 2026; lib/outbox/taps.ts,
// app/api/taps/route.ts): a like, a follow and an "I saw this too" each say what was wanted, so doing one twice changes
// nothing, and each keeps the time it was tapped; a comment keeps the time it was written, when that can be believed.
// Against a real (temporary) database. People and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { toggleFollow, toggleLike } = await import("@/lib/posts/votes");
const { toggleCorroborate } = await import("@/lib/posts/corroboration");
const { resetLimits } = await import("@/lib/moderation/limits");
const { REPLY_TYPE } = await import("@/lib/posts/input");

let made = 0;
async function person(name: string): Promise<string> {
  made += 1;
  const username = `${name}_${made}`;
  return (await db.user.create({ data: { email: `${username}@example.test`, username, createdAt: new Date(Date.now() - 7 * 86_400_000) }, select: { id: true } })).id;
}
async function report(authorId: string): Promise<string> {
  return (await createPost(authorId, { type: "REPORT", headline: `The ferry is late ${made}`, body: "The morning ferry left forty minutes late.", place: "Lindale" } as never)).id;
}

describe("taps sent later", () => {
  it("like, follow and say what was wanted, at the time they were tapped, and twice is once", async () => {
    resetLimits();
    const reporter = await person("reporter");
    const reader = await person("reader");
    const post = await report(reporter);
    const tapped = new Date(Date.now() - 3 * 60 * 60_000);

    expect(await toggleLike(reader, post, true, tapped)).toBe(true);
    expect(await toggleLike(reader, post, true, tapped)).toBe(true);
    const like = await db.vote.findFirst({ where: { userId: reader, postId: post, kind: "LIKE" }, select: { createdAt: true } });
    expect(like?.createdAt.toISOString()).toBe(tapped.toISOString());
    expect(await toggleLike(reader, post, false)).toBe(false);
    expect(await toggleLike(reader, post, false)).toBe(false);

    expect(await toggleFollow(reader, { userId: reporter }, true, tapped)).toBe(true);
    expect(await toggleFollow(reader, { userId: reporter }, true, tapped)).toBe(true);
    expect((await db.follow.findFirst({ where: { followerId: reader, userId: reporter }, select: { createdAt: true } }))?.createdAt.toISOString()).toBe(tapped.toISOString());
    expect(await toggleFollow(reader, { userId: reporter }, false)).toBe(false);
    expect(await toggleFollow(reader, { userId: reporter }, false)).toBe(false);

    expect(await toggleCorroborate(reader, post, 120, true, tapped)).toBe(true);
    expect(await toggleCorroborate(reader, post, 120, true, tapped)).toBe(true);
    const saw = await db.vote.findFirst({ where: { userId: reader, postId: post, kind: "CORROBORATE" }, select: { createdAt: true, distance: true } });
    expect([saw?.createdAt.toISOString(), saw?.distance]).toEqual([tapped.toISOString(), 120]);
    expect(await toggleCorroborate(reader, post, null, false)).toBe(false);
    expect(await toggleCorroborate(reader, post, null, false)).toBe(false);
  });

  it("keep a comment's time as it was written, if it can be believed", async () => {
    resetLimits();
    const reporter = await person("reporter");
    const reader = await person("reader");
    const post = await report(reporter);
    const written = new Date(Date.now() - 2 * 60 * 60_000);
    const kept = await createPost(reader, { type: REPLY_TYPE, body: "It is running again now.", parentId: post, writtenAt: written.toISOString() } as never);
    expect((await db.post.findUnique({ where: { id: kept.id }, select: { createdAt: true } }))?.createdAt.toISOString()).toBe(written.toISOString());
    // (too long ago to believe: it is the time it arrived)
    const old = await createPost(reader, { type: REPLY_TYPE, body: "And it was late yesterday too.", parentId: post, writtenAt: new Date(Date.now() - 5 * 86_400_000).toISOString() } as never);
    const arrived = (await db.post.findUnique({ where: { id: old.id }, select: { createdAt: true } }))!.createdAt.getTime();
    expect(Date.now() - arrived).toBeLessThan(60_000);
  });
});
