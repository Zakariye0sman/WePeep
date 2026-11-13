// Saving posts, muting people and words, a profile's link, pinned post and follow lists, and how often a clip was
// watched (15 October 2026). Against a real (temporary) database. The people and places are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { deletePost } = await import("@/lib/posts/manage");
const { feed } = await import("@/lib/posts/queries");
const { savedAmong, savedPosts, toggleSave } = await import("@/lib/posts/saves");
const { MuteError, addMutedWord, hasMutedWord, quietFor, removeMutedWord, tidyWord, toggleMute } = await import("@/lib/moderation/mutes");
const { LINKS_MAX, PIN_MAX, ProfileError, followCounts, followedByYourOwn, followersOf, followingOf, linksFrom, pinPost, pinnedPosts, similarAccounts, websiteFrom } = await import("@/lib/accounts/profile");
const { toggleFollow, toggleRepost } = await import("@/lib/posts/votes");
const { notify } = await import("@/lib/notifications");
const { commentsOn } = await import("@/lib/posts/comments");

let made = 0;
const person = async (name: string) => (await db.user.create({ data: { createdAt: new Date(Date.now() - 7 * 86_400_000), email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}` }, select: { id: true } })).id;
const report = async (author: string, headline: string, body = "Something happened on Kelso Street.") => (await createPost(author, { type: "REPORT", headline, body, place: "Kelso Street" })).id;
const breaking = async (viewerId: string) => (await feed({ tab: "breaking", viewerId })).posts.map((post) => post.id);

let ana: string, ben: string, cara: string;
beforeAll(async () => {
  [ana, ben, cara] = await Promise.all([person("ana"), person("ben"), person("cara")]);
});

describe("saving a post", () => {
  it("is the saver's own: on and off, the latest saved first, and never a post taken down", async () => {
    const first = await report(ben, "Bridge closed");
    const second = await report(ben, "Bus late");
    expect(await toggleSave(ana, first)).toBe(true);
    expect(await toggleSave(ana, second)).toBe(true);
    expect([...(await savedAmong(ana, [first, second]))].sort()).toEqual([first, second].sort());
    expect(await savedAmong(cara, [first, second])).toEqual(new Set());   // (nobody else sees what someone saved)
    expect(await savedAmong(null, [first])).toEqual(new Set());
    expect((await savedPosts(ana)).posts.map((post) => post.id)).toEqual([second, first]);
    expect(await toggleSave(ana, second)).toBe(false);
    expect((await savedPosts(ana)).posts.map((post) => post.id)).toEqual([first]);
    await db.post.update({ where: { id: first }, data: { removedAt: new Date(), removalReason: "SPAM" } });
    expect((await savedPosts(ana)).posts).toEqual([]);
    expect(await toggleSave(ana, first)).toBe(false);   // (a post taken down cannot be saved again)
  });

  it("goes when the post is deleted", async () => {
    const id = await report(cara, "Market moved");
    await toggleSave(ana, id);
    await deletePost(cara, id);
    expect(await db.save.count({ where: { postId: id } })).toBe(0);
  });
});

describe("muting", () => {
  it("keeps a muted person's posts, and their reposts, out of the feeds; unmuted, they are back", async () => {
    const noisy = await person("noisy");
    const theirs = await report(noisy, "Noisy report");
    const neighbours = await report(cara, "Quiet report");
    expect(await toggleMute(ana, noisy)).toBe(true);
    expect(await breaking(ana)).not.toContain(theirs);
    expect(await breaking(ana)).toContain(neighbours);
    expect(await breaking(ben)).toContain(theirs);   // (only the muter is spared it)
    // what they repost stays out of Following too
    await toggleFollow(ana, { userId: noisy });
    await toggleRepost(noisy, neighbours);
    const following = (await feed({ tab: "following", viewerId: ana })).posts;
    expect(following.map((post) => post.id)).not.toContain(theirs);
    expect(following.some((post) => post.repostedBy?.username?.startsWith("noisy"))).toBe(false);
    expect(await toggleMute(ana, noisy)).toBe(false);
    expect(await breaking(ana)).toContain(theirs);
    expect(await toggleMute(ana, ana)).toBe(false);   // (nobody mutes themselves)
  });

  it("keeps a blocked person's posts out of the blocker's feeds too, as a mute does, and theirs alone", async () => {
    const rude = await person("rude");
    const theirs = await report(rude, "Rude report");
    await db.block.create({ data: { blockerId: ana, blockedId: rude } });
    expect((await quietFor(ana)).people).toContain(rude);
    expect(await breaking(ana)).not.toContain(theirs);
    expect(await breaking(ben)).toContain(theirs);
    // (never an anonymous post for who wrote it: keeping it out would say whose it is)
    const unsigned = await createPost(rude, { type: "REPORT", headline: "Unsigned report", body: "Posted without a name, on Kelso Street.", place: "Kelso Street", anonymous: true } as never);
    expect(await breaking(ana)).toContain(unsigned.id);
  });

  it("keeps out what has a muted word or phrase in it, capitals or not, and only for the person who muted it", async () => {
    const id = await report(ben, "Roadworks again", "The ROADWORKS on Kelso Street started at six.");
    await addMutedWord(ana, "  RoadWorks ");
    expect((await quietFor(ana)).words).toEqual(["roadworks"]);
    expect(await breaking(ana)).not.toContain(id);
    expect(await breaking(cara)).toContain(id);
    const word = await db.mutedWord.findFirstOrThrow({ where: { userId: ana } });
    await removeMutedWord(cara, word.id);   // (nobody takes away someone else's)
    expect((await quietFor(ana)).words).toEqual(["roadworks"]);
    await removeMutedWord(ana, word.id);
    expect(await breaking(ana)).toContain(id);
    await expect(addMutedWord(ana, "   ")).rejects.toBeInstanceOf(MuteError);
    await expect(addMutedWord(ana, "x".repeat(61))).rejects.toBeInstanceOf(MuteError);
    expect(tidyWord("  Night   Market ")).toBe("night market");
    expect(hasMutedWord("A night MARKET opened", ["night market"])).toBe(true);
    expect(hasMutedWord("A market opened", ["night market"])).toBe(false);
  });

  it("folds a muted person's comment, or one with a muted word, away; and their doings notify nobody who muted them", async () => {
    const loud = await person("loud");
    const post = await report(cara, "Library open late");
    await createPost(loud, { type: "DEBATE", parentId: post, body: "First." });
    await createPost(ben, { type: "DEBATE", parentId: post, body: "Spoilers about the match." });
    await toggleMute(ana, loud);
    await addMutedWord(ana, "spoilers");
    const seen = (await commentsOn(post, ana))!.comments;
    expect(seen.map((comment) => [comment.body, comment.muted])).toEqual([["First.", true], ["Spoilers about the match.", true]]);
    expect((await commentsOn(post, cara))!.comments.every((comment) => !comment.muted)).toBe(true);
    expect(await notify({ userId: ana, kind: "FOLLOW", actorId: loud })).toBe(false);
    expect(await notify({ userId: cara, kind: "FOLLOW", actorId: loud })).toBe(true);
  });
});

describe("a profile", () => {
  it("keeps a link as an address of the web, putting https:// in front when it was left off", () => {
    expect(websiteFrom("example.com")).toBe("https://example.com/");
    expect(websiteFrom("  https://example.com/me ")).toBe("https://example.com/me");
    expect(websiteFrom("")).toBeNull();
    expect(() => websiteFrom("javascript:alert(1)")).toThrow(ProfileError);
    expect(() => websiteFrom("not a link")).toThrow(ProfileError);
    expect(() => websiteFrom(`https://example.com/${"x".repeat(200)}`)).toThrow(ProfileError);
  });

  it("suggests accounts its followers follow most, and says which of the reader's own follow it, if their lists are public", async () => {
    const [target, reader, fanA, fanB, liked, alsoLiked, hidden] = await Promise.all([person("target"), person("reader"), person("fana"), person("fanb"), person("liked"), person("alsoliked"), person("hidden")]);
    await db.user.update({ where: { id: hidden }, data: { searchable: false } });
    const follow = (from: string, to: string) => db.follow.create({ data: { followerId: from, userId: to } });
    await Promise.all([follow(fanA, target), follow(fanB, target), follow(reader, target), follow(fanA, liked), follow(fanB, liked), follow(fanB, alsoLiked), follow(fanA, hidden), follow(fanB, hidden)]);
    expect((await similarAccounts(target, reader)).map((one) => one.id)).toEqual([liked, alsoLiked]);   // (never someone hidden from searches)
    await follow(reader, liked);
    expect((await similarAccounts(target, reader)).map((one) => one.id)).toEqual([alsoLiked]);   // (nor one the reader follows already)
    await Promise.all([follow(reader, fanA), follow(reader, fanB)]);
    await db.user.update({ where: { id: fanB }, data: { showFollows: false } });
    const by = await followedByYourOwn(target, reader);
    expect([by.count, by.names.length]).toEqual([1, 1]);   // (fanB keeps their lists to themselves: not said)
  });

  it("keeps up to four more links after the website, each once, as a link is kept", () => {
    expect(LINKS_MAX).toBe(5);
    expect(linksFrom(["instagram.com/ashby", "", "https://instagram.com/ashby", "  ", "example.org", "a.example", "b.example", "c.example"])).toEqual([
      "https://instagram.com/ashby",
      "https://example.org/",
      "https://a.example/",
      "https://b.example/",
    ]);
    expect(() => linksFrom(["javascript:alert(1)"])).toThrow(ProfileError);
  });

  it("pins the person's own posts, three at most (a fourth unpins the oldest), never someone else's or a reply", async () => {
    const own = await report(ana, "My report");
    const others = await report(ben, "Their report");
    const reply = (await createPost(ana, { type: "DEBATE", parentId: others, body: "A reply." })).id;
    await pinPost(ana, own);
    expect(await pinnedPosts(ana)).toEqual([own]);
    await expect(pinPost(ana, others)).rejects.toBeInstanceOf(ProfileError);
    await expect(pinPost(ana, reply)).rejects.toBeInstanceOf(ProfileError);
    expect(PIN_MAX).toBe(3);
    const more = [await report(ana, "Second"), await report(ana, "Third"), await report(ana, "Fourth")];
    for (const id of more) {
      await new Promise((resolve) => setTimeout(resolve, 5));   // (each pinned a moment after the one before)
      await pinPost(ana, id);
    }
    expect(await pinnedPosts(ana)).toEqual([...more].reverse());   // (the first one pinned made way for the fourth)
    await pinPost(ana, more[1], false);
    expect(await pinnedPosts(ana)).toEqual([more[2], more[0]]);
  });

  it("counts and lists who follows the person and whom (and which places) they follow, never their news topics", async () => {
    const fan = await person("fan");
    const star = await person("star");
    await toggleFollow(fan, { userId: star });
    const place = await db.location.findFirstOrThrow({ where: { name: "Kelso Street" } });
    await toggleFollow(star, { locationId: place.id });
    const topic = await db.topic.create({ data: { slug: "news-sports", name: "Sports" } });
    await db.follow.create({ data: { followerId: star, topicId: topic.id } });
    expect(await followCounts(star)).toEqual({ followers: 1, following: 1 });
    expect((await followersOf(star)).people.map((one) => one.id)).toEqual([fan]);
    const following = await followingOf(star);
    expect([following.people, following.places.map((one) => one.name)]).toEqual([[], ["Kelso Street"]]);
  });
});

describe("how often a post was opened, or a clip watched", () => {
  it("is a number that goes up when someone else looks, never for its author, nor once it is taken down", async () => {
    const { countView } = await import("@/lib/clips");
    const post = await report(cara, "Not a clip");
    expect(await countView(post, ana)).toBe(1);   // (a post opened counts too, since 17 October 2026: Insights)
    expect(await countView(post, cara)).toBe(1);   // (its author's own looking does not)
    const clip = await db.post.create({ data: { type: "FOOTAGE", clip: true, authorId: cara, body: "A clip." }, select: { id: true } });
    expect(await countView(clip.id)).toBe(1);
    expect(await countView(clip.id, ana)).toBe(2);
    await db.post.update({ where: { id: clip.id }, data: { removedAt: new Date(), removalReason: "SPAM" } });
    expect(await countView(clip.id)).toBeNull();
  });

  it("can not be run up by someone not signed in asking again and again from one connection", async () => {
    const { countView } = await import("@/lib/clips");
    const { LimitError, take } = await import("@/lib/moderation/limits");
    const clip = await db.post.create({ data: { type: "FOOTAGE", clip: true, authorId: cara, body: "Another clip." }, select: { id: true } });
    // (a connection that has already watched as much as an hour allows: lib/moderation/limits.ts, "view")
    for (let at = 0; at < 600; at++) take("view", "connection-runs-it-up");
    await expect(countView(clip.id, null, "connection-runs-it-up")).rejects.toBeInstanceOf(LimitError);
    expect(await countView(clip.id, null, "another-connection")).toBe(1);
  });
});
