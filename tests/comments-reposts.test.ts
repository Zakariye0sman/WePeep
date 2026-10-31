// What people do beside a clip, and what comes of it: comments (the post's replies, read as the panel reads them),
// likes on comments, and reposts. The rules that must hold: comments are in the order they were written, whoever
// liked what; a comment that is gone leaves a place only where others answered it; a repost is of someone else's
// post, tells its author once, shows on the reposter's profile and to the people who follow them, and moves nothing
// in any feed that is ordered by evidence. Against a real (temporary) database. People and places are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { commentsOn } = await import("@/lib/posts/comments");
const { COMMENTS_SHOWN, threadsOf } = await import("@/lib/posts/comments-rules");
const { notificationsFor } = await import("@/lib/notifications");
const { createPost } = await import("@/lib/posts/create");
const { deletePost } = await import("@/lib/posts/manage");
const { feed, PAGE_SIZE, postsBy } = await import("@/lib/posts/queries");
const { toggleFollow, toggleLike, toggleRepost } = await import("@/lib/posts/votes");

let ana: string, ben: string, cara: string, dev: string;
beforeAll(async () => {
  const make = (name: string) => db.user.create({ data: { createdAt: new Date(Date.now() - 7 * 86_400_000), email: `${name}@example.test`, username: name }, select: { id: true } });
  [ana, ben, cara, dev] = (await Promise.all([make("ana_films"), make("ben_comments"), make("cara_reposts"), make("dev_follows")])).map((user) => user.id);
});

let minute = 0;
/** A post of its own, at a time of its own (a minute after the one before, so that order is never left to chance). */
async function post(author: string, body: string): Promise<string> {
  const { id } = await createPost(author, { type: "REPORT", headline: body, body });
  minute += 1;
  await db.post.update({ where: { id }, data: { createdAt: new Date(Date.UTC(2031, 0, 1, 12, minute)) } });
  return id;
}
/** A comment: on a post, or in answer to another comment. */
async function comment(author: string, parentId: string, body: string): Promise<string> {
  const { id } = await createPost(author, { type: "DEBATE", body, parentId });
  minute += 1;
  await db.post.update({ where: { id }, data: { createdAt: new Date(Date.UTC(2031, 0, 1, 12, minute)) } });
  return id;
}
/** A repost, at a time of its own. */
async function repost(by: string, postId: string): Promise<void> {
  expect(await toggleRepost(by, postId)).toBe(true);
  minute += 1;
  await db.vote.updateMany({ where: { userId: by, kind: "REPOST", postId }, data: { createdAt: new Date(Date.UTC(2031, 0, 1, 12, minute)) } });
}

describe("the comments on a post", () => {
  it("are everything said under it, in the order it was written, with each one's likes and whether you gave one", async () => {
    const clip = await post(ana, "The footbridge is closed again.");
    const first = await comment(ben, clip, "Since when?");
    const answer = await comment(ana, first, "Since Monday morning.");
    const second = await comment(cara, clip, "The council said two weeks.");
    const deeper = await comment(ben, answer, "Thanks.");
    // a like on someone else's comment, and on one's own
    await toggleLike(ana, first);
    await toggleLike(ben, first);
    await toggleLike(cara, second);

    const forBen = (await commentsOn(clip, ben))!;
    expect(forBen.total).toBe(4);
    expect(forBen.more).toBe(false);
    expect(forBen.comments.map((one) => one.id)).toEqual([first, answer, second, deeper]);   // (the second has fewer likes and is not moved)
    expect(forBen.comments.map((one) => [one.body, one.parentId, one.likes, one.liked])).toEqual([
      ["Since when?", clip, 2, true],
      ["Since Monday morning.", first, 0, false],
      ["The council said two weeks.", clip, 1, false],
      ["Thanks.", answer, 0, false],
    ]);
    expect(forBen.comments[0].author).toEqual({ username: "ben_comments", displayName: null, avatarId: null });
    // a visitor reads the same, and has liked nothing
    const forVisitor = (await commentsOn(clip, null))!;
    expect(forVisitor.comments.map((one) => [one.likes, one.liked])).toEqual([[2, false], [0, false], [1, false], [0, false]]);

    // as the panel arranges them: each comment on the post, and under it the conversation it started
    const threads = threadsOf(forBen.comments, clip);
    expect(threads.map((thread) => [thread.comment.id, thread.answers.map((one) => [one.comment.id, one.to])])).toEqual([
      [first, [[answer, null], [deeper, "@ana_films"]]],
      [second, []],
    ]);
  });

  it("tell the person answered, and nobody else", async () => {
    const clip = await post(ana, "Water is off on Mill Street.");
    const first = await comment(ben, clip, "Here too.");
    await comment(cara, first, "And on Harbour Row.");
    const told = async (who: string) => (await notificationsFor(who)).filter((note) => note.kind === "REPLY").map((note) => note.detail);
    expect(await told(ana)).toContain("Here too.");
    expect(await told(ben)).toContain("And on Harbour Row.");
    expect(await told(ana)).not.toContain("And on Harbour Row.");   // (an answer to a comment is for the person who wrote the comment)
    expect(await told(cara)).not.toContain("And on Harbour Row.");
  });

  it("leave a place for a comment that is gone only where others answered it", async () => {
    const clip = await post(ana, "A tree is down on Quarry Lane.");
    const unanswered = await comment(ben, clip, "Deleted, and nobody answered.");
    const answered = await comment(ben, clip, "Deleted, but answered.");
    const under = await comment(cara, answered, "I saw it too.");
    const spam = await comment(dev, clip, "Buy my ladders.");
    const underSpam = await comment(cara, spam, "This is an advert.");
    await deletePost(ben, unanswered);
    await deletePost(ben, answered);
    await db.post.update({ where: { id: spam }, data: { removedAt: new Date(), removalReason: "SPAM" } });

    const list = (await commentsOn(clip, null))!;
    expect(list.total).toBe(2);   // what is still there
    expect(list.comments.map((one) => [one.id, one.body, one.gone])).toEqual([
      [answered, "", "Deleted by its author."],
      [under, "I saw it too.", null],
      [spam, "", "Removed by a moderator. Reason: Spam."],
      [underSpam, "This is an advert.", null],
    ]);
    // (what was said in a removed comment is not sent, whatever is still in the database)
    expect(JSON.stringify(list)).not.toContain("ladders");
    // once the answers are gone too, so is the place
    await deletePost(cara, under);
    expect((await commentsOn(clip, null))!.comments.map((one) => one.id)).toEqual([spam, underSpam]);
  });

  it("are not there for a post that is gone, a comment, or nothing at all", async () => {
    const clip = await post(ana, "Soon removed.");
    const first = await comment(ben, clip, "A comment.");
    expect(await commentsOn(first, null)).toBeNull();   // (the panel is a post's, not a comment's)
    expect(await commentsOn("no-such-post", null)).toBeNull();
    await db.post.update({ where: { id: clip }, data: { removedAt: new Date(), removalReason: "SPAM" } });
    expect(await commentsOn(clip, null)).toBeNull();
  });

  it("show the first few hundred of a very long discussion, and say there is more", async () => {
    const clip = await post(ana, "A long discussion.");
    const talker = (await db.user.create({ data: { createdAt: new Date(Date.now() - 7 * 86_400_000), email: "talker@example.test", username: "talks_a_lot" }, select: { id: true } })).id;
    const at = Date.UTC(2032, 0, 1);
    await db.post.createMany({ data: Array.from({ length: COMMENTS_SHOWN + 5 }, (_, index) => ({ type: "DEBATE" as const, authorId: talker, body: `Comment ${index + 1}`, parentId: clip, rootId: clip, createdAt: new Date(at + index * 1000) })) });
    const list = (await commentsOn(clip, null))!;
    expect([list.comments.length, list.total, list.more]).toEqual([COMMENTS_SHOWN, COMMENTS_SHOWN + 5, true]);
    expect([list.comments[0].body, list.comments[COMMENTS_SHOWN - 1].body]).toEqual(["Comment 1", `Comment ${COMMENTS_SHOWN}`]);
  });
});

describe("the panel's arrangement", () => {
  const one = (id: string, parentId: string, username: string) => ({ id, parentId, body: id, createdAt: "2031-01-01T12:00:00.000Z", edited: false, challenges: false, author: { username, displayName: null, avatarId: null }, likes: 0, liked: false, gone: null, muted: false });

  it("keeps a comment whose parent is not among those shown, standing by itself", () => {
    const threads = threadsOf([one("a", "clip", "ana"), one("b", "not-shown", "ben"), one("c", "b", "cara")], "clip");
    expect(threads.map((thread) => [thread.comment.id, thread.answers.map((answer) => answer.comment.id)])).toEqual([["a", []], ["b", ["c"]]]);
  });

  it("does not go round for ever if two comments were ever each other's parent", () => {
    expect(threadsOf([one("a", "b", "ana"), one("b", "a", "ben")], "clip")).toEqual([]);
  });
});

describe("a repost", () => {
  it("is of someone else's post that is still there: not one's own, not a comment, not a removed post", async () => {
    const mine = await post(cara, "My own.");
    const theirs = await post(ana, "Somebody else's.");
    const reply = await comment(ben, theirs, "A comment.");
    const removed = await post(ana, "Removed.");
    await db.post.update({ where: { id: removed }, data: { removedAt: new Date(), removalReason: "SPAM" } });
    expect([await toggleRepost(cara, mine), await toggleRepost(cara, reply), await toggleRepost(cara, removed), await toggleRepost(cara, "no-such-post")]).toEqual([false, false, false, false]);
    expect(await db.vote.count({ where: { userId: cara, kind: "REPOST" } })).toBe(0);
    expect(await toggleRepost(cara, theirs)).toBe(true);
    expect(await toggleRepost(cara, theirs)).toBe(false);   // taken back
    expect(await db.vote.count({ where: { userId: cara, kind: "REPOST" } })).toBe(0);
  });

  it("tells the author once, however many times it is taken back and made again, and is not a like", async () => {
    const theirs = await post(ana, "Reposted twice.");
    const before = (await notificationsFor(ana)).filter((note) => note.kind === "REPOST").length;
    await toggleRepost(ben, theirs);
    await toggleRepost(ben, theirs);
    await toggleRepost(ben, theirs);
    const told = (await notificationsFor(ana)).filter((note) => note.kind === "REPOST");
    expect(told.length).toBe(before + 1);
    expect(told[0]).toMatchObject({ text: "@ben_comments reposted your post", href: `/post/${theirs}` });
    expect(await db.vote.count({ where: { postId: theirs, kind: "LIKE" } })).toBe(0);
    // ...and it does not touch the score that decides where a post is shown
    const plain = await post(ana, "Not reposted.");
    const score = async (id: string) => (await db.post.findUniqueOrThrow({ where: { id } })).visibilityScore;
    expect(await score(theirs)).toBe(await score(plain));
  });

  it("is on the reposter's profile with what they posted, newest first, saying it is a repost", async () => {
    const reposter = (await db.user.create({ data: { createdAt: new Date(Date.now() - 7 * 86_400_000), email: "erin@example.test", username: "erin_passes_on" }, select: { id: true } })).id;
    const older = await post(reposter, "Erin's first post.");
    const theirs = await post(ana, "Ana's post, which Erin reposts.");
    const newer = await post(reposter, "Erin's second post.");
    await repost(reposter, theirs);
    const profile = await postsBy(reposter);
    expect(profile.map((card) => [card.id, card.repostedBy?.username ?? null])).toEqual([[theirs, "erin_passes_on"], [newer, null], [older, null]]);
    // Ana's own profile has her post once, as hers
    expect((await postsBy(ana)).filter((card) => card.id === theirs).map((card) => card.repostedBy ?? null)).toEqual([null]);
    // taken back, it is gone from the profile; and a reposted post that is removed is not shown
    await toggleRepost(reposter, theirs);
    expect((await postsBy(reposter)).map((card) => card.id)).toEqual([newer, older]);
    await repost(reposter, theirs);
    await db.post.update({ where: { id: theirs }, data: { removedAt: new Date(), removalReason: "SPAM" } });
    expect((await postsBy(reposter)).map((card) => card.id)).toEqual([newer, older]);
  });

  it("reaches the people who follow the reposter, in Following, once, and no other feed", async () => {
    const reader = (await db.user.create({ data: { createdAt: new Date(Date.now() - 7 * 86_400_000), email: "finn@example.test", username: "finn_reads" }, select: { id: true } })).id;
    const stranger = (await db.user.create({ data: { createdAt: new Date(Date.now() - 7 * 86_400_000), email: "gia@example.test", username: "gia_reports" }, select: { id: true } })).id;
    await toggleFollow(reader, { userId: cara });
    const own = await post(cara, "Cara's own post.");
    const passedOn = await post(stranger, "A stranger's post, which Cara reposts.");
    const unseen = await post(stranger, "A stranger's post nobody reposted.");
    const before = (await feed({ tab: "following", viewerId: reader })).posts.map((card) => card.id);
    expect(before).toContain(own);
    expect(before).not.toContain(passedOn);

    await repost(cara, passedOn);
    const following = (await feed({ tab: "following", viewerId: reader })).posts;
    expect(following.map((card) => card.id).slice(0, 2)).toEqual([passedOn, own]);   // (it stands at the time it was reposted)
    expect(following[0].repostedBy).toEqual({ username: "cara_reposts", displayName: null });
    expect(following.map((card) => card.id)).not.toContain(unseen);

    // someone followed directly, whose post is then reposted by someone else followed: the post is there once
    await toggleFollow(reader, { userId: stranger });
    const both = (await feed({ tab: "following", viewerId: reader })).posts;
    expect(both.filter((card) => card.id === passedOn)).toHaveLength(1);
    expect(both.map((card) => card.id)).toContain(unseen);

    // the feeds ordered by evidence and time do not know about it
    for (const tab of ["breaking", "corroborated"] as const) {
      const cards = (await feed({ tab })).posts;
      expect(cards.every((card) => card.repostedBy === undefined), tab).toBe(true);
      if (tab === "breaking") expect(cards.filter((card) => card.id === passedOn)).toHaveLength(1);   // (there once, where its own time puts it)
    }
  });

  it("is still found when many people someone follows reposted the same thing since", async () => {
    const reader = (await db.user.create({ data: { createdAt: new Date(Date.now() - 7 * 86_400_000), email: "hal@example.test", username: "hal_reads" }, select: { id: true } })).id;
    const quiet = await post(ana, "Reposted by one person, a while ago.");
    const loud = await post(ana, "Reposted by a crowd, just now.");
    const first = (await db.user.create({ data: { createdAt: new Date(Date.now() - 7 * 86_400_000), email: "crowd-0@example.test", username: "crowd_0" }, select: { id: true } })).id;
    await toggleFollow(reader, { userId: first });
    await repost(first, quiet);
    // more of them than a page holds, all reposting the same post afterwards
    for (let number = 1; number <= PAGE_SIZE + 5; number += 1) {
      const one = (await db.user.create({ data: { createdAt: new Date(Date.now() - 7 * 86_400_000), email: `crowd-${number}@example.test`, username: `crowd_${number}` }, select: { id: true } })).id;
      await toggleFollow(reader, { userId: one });
      await repost(one, loud);
    }
    const following = await feed({ tab: "following", viewerId: reader });
    expect(following.posts.map((card) => card.id)).toEqual([loud, quiet]);
    expect(following.posts[0].repostedBy?.username).toBe(`crowd_${PAGE_SIZE + 5}`);   // (the latest of them)
    expect(following.hasMore).toBe(false);
  });
});
