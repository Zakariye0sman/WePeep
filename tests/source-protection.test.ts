// What must never say who wrote an anonymous post, or where a post held back was made, and what else the security test
// of 31 October 2026 found (e2e/security-probe.mjs tries the same from outside, on the production build). Against a real
// (temporary) database. People and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { feed } = await import("@/lib/posts/queries");
const { ANONYMOUS_NAME } = await import("@/lib/posts/anonymous");
const { postsTagged } = await import("@/lib/search/discovery");
const { savedPosts, toggleSave } = await import("@/lib/posts/saves");
const { answerPoll } = await import("@/lib/posts/polls");
const { holdFor } = await import("@/lib/safety/comments");
const { createStory, mayViewStoryFile } = await import("@/lib/stories");
const { safeReturnPath } = await import("@/lib/accounts/session");
const { emailWasChecked } = await import("@/lib/accounts/checked-email");

let made = 0;
async function person(name: string): Promise<string> {
  made += 1;
  const username = `${name}_${made}`;
  return (await db.user.create({ data: { email: `${username}@example.test`, username, displayName: `The real ${name}`, createdAt: new Date(Date.now() - 7 * 86_400_000) }, select: { id: true } })).id;
}
const report = async (authorId: string, extra: Record<string, unknown> = {}): Promise<string> => {
  made += 1;
  return (await createPost(authorId, { type: "REPORT", headline: `Bridge closed at Wexmoor, report ${made}`, body: `The old bridge at Wexmoor was closed at ${made} past nine for repairs. #wexmoor`, place: "Wexmoor", ...extra } as never)).id;
};
const quote = (authorId: string, quoteOfId: string) => createPost(authorId, { type: "REPORT", headline: `Quoting it, ${(made += 1)}`, body: `What it says matters, ${made}.`, quoteOfId } as never);
const reply = (authorId: string, parentId: string) => createPost(authorId, { type: "DEBATE", body: `Is the footbridge open, ${(made += 1)}?`, parentId } as never);
const inBreaking = async (viewerId: string, id: string) => (await feed({ tab: "breaking", viewerId, page: 0, now: new Date() })).posts.some((post) => post.id === id);

describe("who wrote an anonymous post, by looking", () => {
  it("is not said by a tag's page", async () => {
    const source = await person("source");
    const id = await report(source, { anonymous: true });
    const seen = (await postsTagged("wexmoor", null)).find((post) => post.id === id);
    expect(seen?.author.displayName).toBe(ANONYMOUS_NAME);
    expect(JSON.stringify(seen)).not.toContain(source);
  });
  it("is not said by Saved, to whoever saved it", async () => {
    const [source, reader] = [await person("source"), await person("reader")];
    const id = await report(source, { anonymous: true });
    await toggleSave(reader, id);
    const seen = (await savedPosts(reader)).posts[0];
    expect(seen.author.displayName).toBe(ANONYMOUS_NAME);
    expect(JSON.stringify(seen)).not.toContain(source);
  });
  it("is still theirs, to its author", async () => {
    const source = await person("source");
    const id = await report(source, { anonymous: true });
    await toggleSave(source, id);
    expect((await savedPosts(source)).posts[0].author.id).toBe(source);
  });
  it("leaves out a place still held back", async () => {
    const [source, reader] = [await person("source"), await person("reader")];
    const id = await report(source, { anonymous: true, placeDelay: 180, precise: { latitude: 51.1234, longitude: -1.9876 } });
    await toggleSave(reader, id);
    const seen = [(await postsTagged("wexmoor", reader)).find((post) => post.id === id), (await savedPosts(reader)).posts[0]];
    for (const post of seen) {
      expect(post?.location).toBeNull();
      expect(JSON.stringify(post)).not.toContain("51.1234");
    }
  });
});

describe("who wrote an anonymous post, by experiment", () => {
  it("is not found by muting someone: the post stays", async () => {
    const [source, reader] = [await person("source"), await person("reader")];
    const hidden = await report(source, { anonymous: true });
    const named = await report(source);
    await db.mute.create({ data: { muterId: reader, mutedId: source } });
    expect(await inBreaking(reader, hidden)).toBe(true);
    expect(await inBreaking(reader, named)).toBe(false);
  });
  it("is not found by blocking someone: a quote goes through, and a block still counts on a named post", async () => {
    const [source, reader] = [await person("source"), await person("reader")];
    const hidden = await report(source, { anonymous: true });
    const named = await report(source);
    await db.block.create({ data: { blockerId: reader, blockedId: source } });
    await expect(quote(reader, hidden)).resolves.toBeTruthy();
    await expect(quote(reader, named)).rejects.toThrow(/cannot be quoted/);
  });
  it("is not found by being blocked: a reply goes through, tells its author nothing, and a block still counts on a named post", async () => {
    const [source, reader] = [await person("source"), await person("reader")];
    const hidden = await report(source, { anonymous: true });
    const named = await report(source);
    await db.block.create({ data: { blockerId: source, blockedId: reader } });
    await expect(reply(reader, hidden)).resolves.toBeTruthy();
    await expect(reply(reader, named)).rejects.toThrow(/cannot reply/);
    expect(await db.notification.count({ where: { userId: source, actorId: reader } })).toBe(0);
  });
  it("is not found through who they follow: everyone is told the same", async () => {
    const source = await person("source");
    await db.user.update({ where: { id: source }, data: { repliesFrom: "FOLLOWING" } });
    const [followed, stranger] = [await person("followed"), await person("stranger")];
    await db.follow.create({ data: { followerId: source, userId: followed } });
    const hidden = await report(source, { anonymous: true });
    const said = await Promise.all([followed, stranger].map((one) => reply(one, hidden).then(() => "went through", (error: Error) => error.message)));
    expect(said[0]).toBe(said[1]);
    expect(said[0]).toMatch(/The person who posted this/);
  });
  it("is not found by answering a poll", async () => {
    const [source, reader] = [await person("source"), await person("reader")];
    const id = await report(source, { anonymous: true, poll: { options: ["Yes", "No"], days: 1 } });
    await db.block.create({ data: { blockerId: source, blockedId: reader } });
    const poll = await db.poll.findFirstOrThrow({ where: { postId: id }, select: { id: true, options: { select: { id: true } } } });
    await expect(answerPoll(reader, poll.id, poll.options[0].id)).resolves.toBeTruthy();
  });
  it("is not found by a comment being held: restrict and Limits do not reach an anonymous post, approval and hidden words do", async () => {
    const [source, reader] = [await person("source"), await person("reader")];
    await db.restrict.create({ data: { restricterId: source, restrictedId: reader } });
    expect(await holdFor(source, reader, "A fair question")).toBe("restricted");
    expect(await holdFor(source, reader, "A fair question", { anonymous: true })).toBeNull();
    await db.user.update({ where: { id: source }, data: { hiddenCommentWords: "liar" } });
    expect(await holdFor(source, reader, "You are a liar", { anonymous: true })).toBe("words");
    await db.user.update({ where: { id: source }, data: { approveComments: true } });
    expect(await holdFor(source, reader, "A fair question", { anonymous: true })).toBe("approval");
  });
});

describe("a story's picture", () => {
  const file = async (uploaderId: string) => (await db.mediaAsset.create({ data: { uploaderId, kind: "IMAGE", status: "READY", storageKey: `media/test/${(made += 1)}.jpg`, mimeType: "image/jpeg", bytes: 1, sha256: `${made}` }, select: { id: true } })).id;
  it("is for those the story is for", async () => {
    const [author, follower, stranger] = [await person("author"), await person("follower"), await person("stranger")];
    await db.follow.create({ data: { followerId: follower, userId: author } });
    const mediaId = await file(author);
    await createStory(author, { mediaId });
    expect(await mayViewStoryFile(author, mediaId)).toBe(true);
    expect(await mayViewStoryFile(follower, mediaId)).toBe(true);
    expect(await mayViewStoryFile(stranger, mediaId)).toBe(false);
    expect(await mayViewStoryFile(null, mediaId)).toBe(false);
  });
  it("for close friends is for them alone", async () => {
    const [author, follower, friend] = [await person("author"), await person("follower"), await person("friend")];
    for (const one of [follower, friend]) await db.follow.create({ data: { followerId: one, userId: author } });
    await db.closeFriend.create({ data: { userId: author, friendId: friend } });
    const mediaId = await file(author);
    await createStory(author, { mediaId, closeFriends: true });
    expect(await mayViewStoryFile(friend, mediaId)).toBe(true);
    expect(await mayViewStoryFile(follower, mediaId)).toBe(false);
  });
});

describe("where someone is sent after signing in", () => {
  it("is a page of this site, however the address is written", () => {
    for (const away of ["https://evil.example/", "//evil.example/", "/\\evil.example/", "/\t/evil.example/", "/\n/evil.example/", "/\r/evil.example/"]) expect(safeReturnPath(away)).toBe("/");
    expect(safeReturnPath("/search?q=a b")).toBe("/search?q=a b");
  });
});

describe("signing in with Google or Apple", () => {
  it("counts only an address they say they checked", () => {
    expect(emailWasChecked({ email_verified: true })).toBe(true);
    expect(emailWasChecked({ email_verified: "true" })).toBe(true);
    for (const profile of [{ email_verified: false }, { email_verified: "false" }, {}, null, undefined]) expect(emailWasChecked(profile)).toBe(false);
  });
});
