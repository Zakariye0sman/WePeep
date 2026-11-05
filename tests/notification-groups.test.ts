// Notifications said once for many (the owner, 15 October 2026: "Grouping ('Ana and 3 others liked…')", "A
// Mentions-only view"), against a real (temporary) database. The rules that must hold: likes on one post, reposts of
// one post and new followers within a day are one line, naming the newest, with how many others; a reply or a mention
// is never folded; a phone is told the same way, of what is not yet seen, in one line that replaces the one before;
// the Mentions list has mentions and replies alone, and opening it marks only those seen. The people are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { markAllRead, namesTogether, notificationsFor, notify, phoneWords, unreadNotificationCount } = await import("@/lib/notifications");

let made = 0;
const person = async (name: string) =>
  (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}`, displayName: `${name[0].toUpperCase()}${name.slice(1)}` }, select: { id: true, username: true } }));
const post = async (author: string, body: string) => (await createPost(author, { type: "LOCAL_ISSUE", headline: body, body, place: "Kelso Street" })).id;
/** The newest notification for someone. */
const newest = (userId: string) => db.notification.findFirstOrThrow({ where: { userId }, orderBy: { createdAt: "desc" } });
/** Spaces things out in time (the rows are ordered by when they were made). */
const tick = () => new Promise((done) => setTimeout(done, 5));

let writer: { id: string; username: string | null };
let fans: string[];
beforeAll(async () => {
  writer = await person("writer");
  fans = (await Promise.all(["ana", "ben", "cara", "dev"].map(person))).map((one) => one.id);
});

describe("one line for many", () => {
  it("says the newest by name and how many others, for likes on one post", async () => {
    const postId = await post(writer.id, "The bridge is closed for repairs.");
    for (const fan of fans.slice(0, 3)) {
      await notify({ userId: writer.id, kind: "LIKE", actorId: fan, postId });
      await tick();
    }
    const [line] = (await notificationsFor(writer.id)).filter((note) => note.kind === "LIKE");
    expect(line).toMatchObject({ text: "Cara and 2 others liked your post", count: 3, href: `/post/${postId}`, unread: true });
    expect(line.actors.map((one) => one.displayName)).toEqual(["Cara", "Ben", "Ana"]);
    // two: both names
    expect(namesTogether(["Ana", "Ben"])).toBe("Ana and Ben");
    expect(namesTogether(["Ana"])).toBe("Ana");
  });

  it("keeps apart likes on different posts, likes a day apart, and every reply and mention", async () => {
    const first = await post(writer.id, "The library opens late on Thursdays.");
    const second = await post(writer.id, "The ferry runs every hour.");
    await notify({ userId: writer.id, kind: "LIKE", actorId: fans[0], postId: first });
    await notify({ userId: writer.id, kind: "LIKE", actorId: fans[1], postId: second });
    // a like on the first post, more than a day before the newest one
    const old = await notify({ userId: writer.id, kind: "LIKE", actorId: fans[2], postId: first });
    expect(old).toBe(true);
    await db.notification.updateMany({ where: { userId: writer.id, actorId: fans[2], postId: first }, data: { createdAt: new Date(Date.now() - 30 * 3_600_000) } });
    for (const fan of fans.slice(0, 2)) await notify({ userId: writer.id, kind: "REPLY", actorId: fan, postId: first, detail: `A reply from ${fan}` });
    const notes = await notificationsFor(writer.id);
    expect(notes.filter((note) => note.kind === "LIKE" && note.href === `/post/${first}`).map((note) => note.count)).toEqual([1, 1]);
    expect(notes.filter((note) => note.kind === "LIKE" && note.href === `/post/${second}`).map((note) => note.count)).toEqual([1]);
    expect(notes.filter((note) => note.kind === "REPLY").map((note) => note.count)).toEqual([1, 1]);
  });

  it("folds new followers, leading to the person's own list of them", async () => {
    const someone = await person("someone");
    for (const fan of fans.slice(0, 2)) await notify({ userId: someone.id, kind: "FOLLOW", actorId: fan });
    const [line] = await notificationsFor(someone.id, { me: someone.username });
    expect(line).toMatchObject({ kind: "FOLLOW", text: "Ben and Ana followed you", count: 2, href: `/u/${someone.username}/follows?tab=followers` });
    // one alone leads to that person
    const other = await person("other");
    await notify({ userId: other.id, kind: "FOLLOW", actorId: fans[3] });
    expect((await notificationsFor(other.id, { me: other.username }))[0].href).toMatch(/^\/u\/dev_/);
  });
});

describe("a phone", () => {
  it("is told the same words, of what is not yet seen, in one line that replaces the last", async () => {
    const reader = await person("reader");
    const postId = await post(reader.id, "The market moves to the square.");
    await notify({ userId: reader.id, kind: "LIKE", actorId: fans[0], postId });
    expect(await phoneWords((await newest(reader.id)).id)).toMatchObject({ body: "Ana liked your post", url: `/post/${postId}`, tag: `like-${postId}` });
    await tick();
    await notify({ userId: reader.id, kind: "LIKE", actorId: fans[1], postId });
    expect(await phoneWords((await newest(reader.id)).id)).toMatchObject({ body: "Ben and Ana liked your post", tag: `like-${postId}` });
    // seen: those are not counted again, and a seen one says nothing
    await markAllRead(reader.id);
    const seen = await newest(reader.id);
    expect(await phoneWords(seen.id)).toBeNull();
    await tick();
    await notify({ userId: reader.id, kind: "LIKE", actorId: fans[2], postId });
    expect((await phoneWords((await newest(reader.id)).id))?.body).toBe("Cara liked your post");
    // a mention is its own, under its own tag
    await notify({ userId: reader.id, kind: "MENTION", actorId: fans[3], postId, detail: "@reader look at this" });
    const mention = await newest(reader.id);
    expect(await phoneWords(mention.id)).toMatchObject({ body: "Dev mentioned you", tag: `notification-${mention.id}` });
  });
});

describe("the Mentions list", () => {
  it("has mentions and replies alone, and opening it marks only those seen", async () => {
    const talked = await person("talked");
    const postId = await post(talked.id, "The pool reopens on Monday.");
    await notify({ userId: talked.id, kind: "LIKE", actorId: fans[0], postId });
    await notify({ userId: talked.id, kind: "REPLY", actorId: fans[1], postId, detail: "Good to hear." });
    await notify({ userId: talked.id, kind: "MENTION", actorId: fans[2], postId, detail: "@talked was right" });
    const mentions = await notificationsFor(talked.id, { show: "mentions" });
    expect(mentions.map((note) => note.kind).sort()).toEqual(["MENTION", "REPLY"]);
    await markAllRead(talked.id, "mentions");
    expect(await unreadNotificationCount(talked.id)).toBe(2);   // (the welcome to a first report, and the like, not yet seen)
    expect((await notificationsFor(talked.id)).find((note) => note.kind === "LIKE")?.unread).toBe(true);
  });
});
