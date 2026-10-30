// Home's feeds since the owner's spec of 29 October 2026 (Following / Nearby / Breaking: lib/posts/queries.ts and
// lib/posts/ranking.ts), "Developing" (lib/posts/developing.ts), and the comments' sheet's data: the post's context and
// the comment its reporter pinned (lib/posts/comments.ts). Against a real (temporary) database. Places and people are
// fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { feed } = await import("@/lib/posts/queries");
const { closeness, nearbyScore, trackRecordFactor, NEARBY_KM } = await import("@/lib/posts/ranking");
const { isDeveloping, latestPart } = await import("@/lib/posts/developing");
const { CommentError, commentsOn, pinComment } = await import("@/lib/posts/comments");
const { decide } = await import("@/lib/posts/verification");
const { resetLimits } = await import("@/lib/moderation/limits");

const HOUR = 3_600_000;
let made = 0;
async function person(name: string, data: Record<string, unknown> = {}): Promise<string> {
  made += 1;
  const username = `${name}_${made}`;
  return (await db.user.create({ data: { email: `${username}@example.test`, username, createdAt: new Date(Date.now() - 7 * 24 * HOUR), ...data } as never, select: { id: true } })).id;
}
let words = 0;
async function report(authorId: string, place: string, extra: Record<string, unknown> = {}): Promise<string> {
  words += 1;
  return (await createPost(authorId, { type: "REPORT", headline: `Market stalls moved at ${place}, report ${words}`, body: `The stalls were moved to the square at ${words} minutes past eight.`, place, ...extra })).id;
}
/** A place with a point on the map. */
async function placeAt(name: string, latitude: number, longitude: number) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return db.location.upsert({ where: { slug }, update: { latitude, longitude }, create: { slug, name, latitude, longitude }, select: { id: true } });
}

describe("Nearby's ranking", () => {
  it("weighs a reporter's track record from 0.8 to 1.2, a newcomer in the middle", () => {
    expect(trackRecordFactor({ verified: 0, disputed: 0, false: 0 })).toBeCloseTo(1, 10);
    expect(trackRecordFactor({ verified: 50, disputed: 0, false: 0 })).toBeGreaterThan(1.18);
    expect(trackRecordFactor({ verified: 0, disputed: 0, false: 50 })).toBeLessThan(0.82);
    expect(trackRecordFactor({ verified: 2, disputed: 2, false: 0 })).toBeGreaterThan(1);
  });

  it("counts a farther place less, down to half at the edge", () => {
    expect(closeness(0)).toBe(1);
    expect(closeness(NEARBY_KM)).toBe(0.5);
    expect(closeness(NEARBY_KM * 3)).toBe(0.5);
  });

  it("puts accuracy before popularity: a false post sinks, a verified one rises; likes are not an input", () => {
    const now = new Date();
    const base = { visibilityScore: 0.5, postedAt: now, distanceKm: 0, track: { verified: 0, disputed: 0, false: 0 } };
    expect(nearbyScore({ ...base, status: "VERIFIED" }, now)).toBeGreaterThan(nearbyScore({ ...base, status: "UNVERIFIED" }, now));
    expect(nearbyScore({ ...base, status: "FALSE" }, now)).toBeLessThan(nearbyScore({ ...base, status: "DISPUTED" }, now));
    expect(nearbyScore({ ...base, status: "UNVERIFIED", postedAt: new Date(now.getTime() - 48 * HOUR) }, now)).toBeLessThan(nearbyScore({ ...base, status: "UNVERIFIED" }, now));
  });
});

describe("Home's feeds", () => {
  it("Breaking: every report newest first, leaving out what was shown false", async () => {
    resetLimits();
    const ana = await person("ana");
    const checker = await person("checker", { verifierAs: "REVIEWER" });
    const older = await report(ana, "Fenmouth");
    const newer = await report(ana, "Fenmouth");
    const wrong = await report(ana, "Fenmouth");
    const now = Date.now();
    await db.post.update({ where: { id: older }, data: { createdAt: new Date(now - 3 * HOUR) } });
    await db.post.update({ where: { id: newer }, data: { createdAt: new Date(now - HOUR) } });
    await decide(checker, wrong, "FALSE", "The stalls never moved: the market photo is from last year.");
    const order = (await feed({ tab: "breaking" })).posts.map((card) => card.id);
    expect(order.indexOf(newer)).toBeLessThan(order.indexOf(older));
    expect(order).not.toContain(wrong);
  });

  it("Nearby: asks for a place first, then shows the reader's place and places near it, not far ones", async () => {
    const reader = await person("reader");
    expect((await feed({ tab: "nearby" })).empty).toBe("sign-in");
    expect((await feed({ tab: "nearby", viewerId: reader })).empty).toBe("no-place");
    const home = await placeAt("Ashby Cross", 52.0, -1.0);
    await placeAt("Ashby Mill", 52.05, -1.02);   // (about 6 km away)
    await placeAt("Far Harbour", 53.5, -1.0);   // (about 167 km away)
    await db.user.update({ where: { id: reader }, data: { homeLocationId: home.id } });
    const writer = await person("writer");
    const here = await report(writer, "Ashby Cross");
    const near = await report(writer, "Ashby Mill");
    const far = await report(writer, "Far Harbour");
    const nearby = await feed({ tab: "nearby", viewerId: reader });
    const ids = nearby.posts.map((card) => card.id);
    expect(nearby.place).toBe("Ashby Cross");
    expect(ids).toContain(here);
    expect(ids).toContain(near);
    expect(ids).not.toContain(far);
    expect(ids.indexOf(here)).toBeLessThan(ids.indexOf(near));   // (the same age: the nearer first)
  });
});

describe("Developing", () => {
  it("is a recent report its reporter changed in the last two hours", () => {
    const now = new Date();
    const ago = (hours: number) => new Date(now.getTime() - hours * HOUR);
    expect(isDeveloping({ createdAt: ago(1) }, now)).toBe(false);   // (new, but nothing changed since)
    expect(isDeveloping({ createdAt: ago(3), latestPartAt: ago(0.5) }, now)).toBe(true);
    expect(isDeveloping({ createdAt: ago(3), editedAt: ago(1) }, now)).toBe(true);
    expect(isDeveloping({ createdAt: ago(3), statusAt: ago(3) }, now)).toBe(false);
    expect(isDeveloping({ createdAt: ago(8), latestPartAt: ago(0.5) }, now)).toBe(false);   // (too old to be developing)
    // (an addition answers the post or an earlier addition; the reporter answering a comment is not one)
    const thread = [
      { createdAt: ago(0.1), authorId: "me", parent: { authorId: "someone" } },
      { createdAt: ago(0.2), authorId: "someone", parent: { authorId: "me" } },
      { createdAt: ago(1), authorId: "me", parent: { authorId: "me" } },
    ];
    expect(latestPart("me", thread)).toEqual(ago(1));
  });
});

describe("the comments' sheet", () => {
  it("says what is known above the comments: the label, what it means and a verifier's decision", async () => {
    const author = await person("teller");
    const checker = await person("checker", { verifierAs: "NEWSROOM" });
    const postId = await report(author, "Fenmouth");
    expect((await commentsOn(postId, null))?.context).toMatchObject({ status: "UNVERIFIED", decision: null });
    await decide(checker, postId, "VERIFIED", "The council's notice confirms the stalls moved.", ["https://council.example/notice"]);
    const context = (await commentsOn(postId, null))?.context;
    expect(context).toMatchObject({ status: "VERIFIED", decision: { note: "The council's notice confirms the stalls moved.", as: "partner newsroom", sources: 1 } });
  });

  it("lets the reporter pin one comment written on the post, and nobody else", async () => {
    resetLimits();
    const author = await person("pinner");
    const other = await person("commenter");
    const postId = await report(author, "Fenmouth");
    const comment = await createPost(other, { type: "DEBATE", parentId: postId, body: "I saw them moving the stalls too." });
    const answer = await createPost(author, { type: "DEBATE", parentId: comment.id, body: "Thanks, what time was it?" });
    await expect(pinComment(other, postId, comment.id)).rejects.toThrow(CommentError);
    await expect(pinComment(author, postId, answer.id)).rejects.toThrow(/written on the post/);
    await pinComment(author, postId, comment.id);
    expect(await commentsOn(postId, author)).toMatchObject({ pinnedId: comment.id, mine: true });
    expect((await commentsOn(postId, other))?.mine).toBe(false);
    await pinComment(author, postId, null);
    expect((await commentsOn(postId, author))?.pinnedId).toBeNull();
  });
});
