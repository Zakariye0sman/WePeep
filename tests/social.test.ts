// Social (the news app spec, batch 7; docs/features/social.md): close friends, a story's poll and question, highlights,
// notes above the Inbox, the local reporter directory, broadcast channels, communities and finding friends. Against a
// real (temporary) database. People and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { decide } = await import("@/lib/posts/verification");
const { feed } = await import("@/lib/posts/queries");
const { addToHighlight, answerStoryQuestion, createStory, deleteHighlight, expireStories, hasStories, highlightStories, highlightsOf, storiesOf, storyRow, takeOutOfHighlight, voteOnStory, StoryError } = await import("@/lib/stories");
const { answerWords, pollShares, readPoll, readQuestion } = await import("@/lib/stories/stickers");
const { setCloseFriend } = await import("@/lib/social/close-friends");
const { notesFor, setNote, NOTE_HOURS } = await import("@/lib/social/notes");
const { reportersNear } = await import("@/lib/social/directory");
const { ChannelError, channelPage, channelsJoined, joinChannel, muteChannel, openChannel, postToChannel, reactToUpdate } = await import("@/lib/social/channels");
const { CommunityError, communityPage, joinCommunity, manageMember, startCommunity, takeOutOfCommunity } = await import("@/lib/social/communities");
const { emailFingerprint, findByFingerprints, setFindable } = await import("@/lib/social/find");
const { resetLimits } = await import("@/lib/moderation/limits");

let made = 0;
async function person(name: string, data: Record<string, unknown> = {}): Promise<{ id: string; username: string; email: string }> {
  made += 1;
  const username = `${name}_${made}`;
  const email = `${username}@example.test`;
  const { id } = await db.user.create({ data: { email, username, createdAt: new Date(Date.now() - 7 * 86_400_000), ...data } as never, select: { id: true } });
  return { id, username, email };
}
const follow = (followerId: string, userId: string) => db.follow.create({ data: { followerId, userId } });
let words = 0;
async function report(authorId: string, place = "Lindale", extra: Record<string, unknown> = {}): Promise<string> {
  words += 1;
  return (await createPost(authorId, { type: "REPORT", headline: `Market moved at ${place}, report ${words}`, body: `The Saturday market moved to the square, ${words}.`, place, ...extra } as never)).id;
}

describe("a story's stickers", () => {
  it("are read as sent: a poll is a question and two different answers", () => {
    expect(readPoll({ question: "  Open  today? ", options: ["Yes", " No "] })).toEqual({ question: "Open today?", options: ["Yes", "No"] });
    expect(readPoll({ question: "Open?", options: ["Yes", "yes"] })).toBeNull();
    expect(readPoll({ question: "", options: ["Yes", "No"] })).toBeNull();
    expect(readPoll({ question: "Open?", options: ["Yes"] })).toBeNull();
    expect(readQuestion("   ")).toBeNull();
    expect(pollShares([0, 0])).toEqual([0, 0]);
    expect(pollShares([1, 2])).toEqual([33, 67]);
    expect(answerWords("Which bridge?", "The old one")).toBe('Answered your question "Which bridge?": The old one');
  });
  it("a poll shows how it stands once chosen, once only, and never to its author as a vote", async () => {
    resetLimits();
    const ana = await person("ana");
    const ben = await person("ben");
    const cat = await person("cat");
    await follow(ben.id, ana.id);
    await follow(cat.id, ana.id);
    const { id } = await createStory(ana.id, { text: "The market", poll: { question: "Better in the square?", options: ["Yes", "No"] } });
    expect((await storiesOf(ben.id, ana.username))!.stories[0].poll).toMatchObject({ chosen: null, shares: null });
    await expect(voteOnStory(ana.id, id, 0)).rejects.toBeInstanceOf(StoryError);
    expect(await voteOnStory(ben.id, id, 0)).toEqual([100, 0]);
    expect(await voteOnStory(ben.id, id, 1)).toEqual([100, 0]);   // (it cannot be changed)
    expect(await voteOnStory(cat.id, id, 1)).toEqual([50, 50]);
    expect((await storiesOf(ana.id, ana.username))!.stories[0].poll).toMatchObject({ shares: [50, 50], votes: 2 });
    await expect(createStory(ana.id, { text: "Both", poll: { question: "A?", options: ["B", "C"] }, question: "D?" })).rejects.toBeInstanceOf(StoryError);
  });
  it("a question's answer reaches its author as a message about that story", async () => {
    resetLimits();
    const ana = await person("ana");
    const ben = await person("ben");
    await follow(ben.id, ana.id);
    const { id } = await createStory(ana.id, { text: "The market", question: "What did you see?" });
    const sent = await answerStoryQuestion(ben.id, id, "  The stalls  by the fountain ");
    const message = await db.message.findFirstOrThrow({ where: { conversationId: sent.conversationId } });
    expect([message.body, message.storyId]).toEqual(['Answered your question "What did you see?": The stalls by the fountain', id]);
  });
});

describe("close friends", () => {
  it("alone see a close-friends story: others do not know it is there", async () => {
    resetLimits();
    const ana = await person("ana");
    const friend = await person("friend");
    const other = await person("other");
    await follow(friend.id, ana.id);
    await follow(other.id, ana.id);
    await setCloseFriend(ana.id, `@${friend.username}`, true);
    await createStory(ana.id, { text: "For a few", closeFriends: true });
    expect((await storyRow(friend.id)).people.map((one) => [one.username, one.closeFriends])).toEqual([[ana.username, true]]);
    expect((await storiesOf(friend.id, ana.username))!.stories[0].closeFriends).toBe(true);
    expect((await storyRow(other.id)).people).toEqual([]);
    expect(await storiesOf(other.id, ana.username)).toBeNull();
    expect(await hasStories(other.id, ana.id)).toBeNull();
    await setCloseFriend(ana.id, friend.username, false);
    expect(await storiesOf(friend.id, ana.username)).toBeNull();
  });
});

describe("highlights", () => {
  it("keep a story on the profile after its day, until it is taken out", async () => {
    resetLimits();
    const ana = await person("ana");
    const ben = await person("ben");
    const { id } = await createStory(ana.id, { text: "The flood, day one" });
    const lost = await createStory(ana.id, { text: "Not kept" });
    const secret = await createStory(ana.id, { text: "For a few", closeFriends: true });
    await expect(addToHighlight(ana.id, secret.id, { title: "No" })).rejects.toBeInstanceOf(StoryError);
    await expect(addToHighlight(ben.id, id, { title: "Not theirs" })).rejects.toBeInstanceOf(StoryError);
    const highlightId = await addToHighlight(ana.id, id, { title: "The flood" });

    const later = new Date(Date.now() + 2 * 86_400_000);
    await expireStories(later);
    expect(await db.story.count({ where: { id: lost.id } })).toBe(0);
    expect(await db.story.count({ where: { id } })).toBe(1);
    expect((await highlightsOf(ana.id, ben.id)).map((one) => [one.title, one.count])).toEqual([["The flood", 1]]);
    expect((await highlightStories(ben.id, highlightId, later))!.stories.map((one) => one.text)).toEqual(["The flood, day one"]);

    await db.block.create({ data: { blockerId: ana.id, blockedId: ben.id } });
    expect(await highlightsOf(ana.id, ben.id)).toEqual([]);
    expect(await highlightStories(ben.id, highlightId, later)).toBeNull();

    await takeOutOfHighlight(ana.id, id, later);
    expect(await db.story.count({ where: { id } })).toBe(0);
    expect(await db.highlight.count({ where: { id: highlightId } })).toBe(0);
  });

  it("are taken away whole by their owner alone: what is past its day goes, what is not stays up until then", async () => {
    resetLimits();
    const ana = await person("ana");
    const ben = await person("ben");
    const old = await createStory(ana.id, { text: "Yesterday's" });
    const highlightId = await addToHighlight(ana.id, old.id, { title: "The storm" });
    const later = new Date(Date.now() + 2 * 86_400_000);
    await expireStories(later);
    const today = await db.story.create({ data: { authorId: ana.id, text: "Today's", expiresAt: new Date(later.getTime() + 86_400_000), highlightId } });

    await deleteHighlight(ben.id, highlightId, later);
    expect(await db.highlight.count({ where: { id: highlightId } })).toBe(1);   // (not theirs: nothing happens)

    await deleteHighlight(ana.id, highlightId, later);
    expect(await db.highlight.count({ where: { id: highlightId } })).toBe(0);
    expect(await db.story.count({ where: { id: old.id } })).toBe(0);
    expect(await db.story.findUnique({ where: { id: today.id }, select: { highlightId: true } })).toEqual({ highlightId: null });
  });
});

describe("notes above the Inbox", () => {
  it("are seen by people who follow each other, for a day", async () => {
    resetLimits();
    const ana = await person("ana");
    const mutual = await person("mutual");
    const oneWay = await person("oneway");
    await follow(mutual.id, ana.id);
    await follow(ana.id, mutual.id);
    await follow(oneWay.id, ana.id);
    await setNote(ana.id, "  At the   town hall ");
    expect((await notesFor(mutual.id)).others.map((one) => one.note)).toEqual(["At the town hall"]);
    expect((await notesFor(oneWay.id)).others).toEqual([]);
    expect((await notesFor(ana.id)).mine?.note).toBe("At the town hall");
    const later = new Date(Date.now() + (NOTE_HOURS + 1) * 3_600_000);
    expect((await notesFor(mutual.id, later)).others).toEqual([]);
    await setNote(ana.id, "");
    expect((await notesFor(ana.id)).mine).toBeNull();
  });
});

describe("the local reporter directory", () => {
  it("puts verified reports first, never counts anonymous ones, and leaves out people who chose not to be found", async () => {
    resetLimits();
    const checker = await person("checker", { verifierAs: "REVIEWER" });
    const trusted = await person("trusted");
    const busy = await person("busy");
    const hidden = await person("hidden");
    const shy = await person("shy", { searchable: false });
    const good = await report(trusted.id, "Oakhurst");
    await decide(checker.id, good, "VERIFIED", "The council's notice says the same.");
    for (let at = 0; at < 3; at += 1) await report(busy.id, "Oakhurst");
    await report(hidden.id, "Oakhurst", { anonymous: true });
    await report(shy.id, "Oakhurst");
    const place = await db.location.findFirstOrThrow({ where: { name: "Oakhurst" } });
    const listed = await reportersNear(place.id, null);
    expect(listed.map((one) => one.username)).toEqual([trusted.username, busy.username]);
    expect(listed[0]).toMatchObject({ reportsHere: 1, verified: 1, accuracy: 100 });
    expect(listed[1]).toMatchObject({ reportsHere: 3, verified: 0, accuracy: null });
    await db.block.create({ data: { blockerId: trusted.id, blockedId: checker.id } });
    expect((await reportersNear(place.id, checker.id)).map((one) => one.username)).toEqual([busy.username]);
  });
});

describe("broadcast channels", () => {
  it("are written by their owner alone; members are told unless they muted it; reactions are counted, never whose", async () => {
    resetLimits();
    const ana = await person("ana");
    const ben = await person("ben");
    const cat = await person("cat");
    const stranger = await person("stranger");
    await expect(postToChannel(ana.id, "Not open yet")).rejects.toBeInstanceOf(ChannelError);
    const channel = await openChannel(ana.id, "Lindale updates", "The town, as it happens");
    expect(await openChannel(ana.id, "Lindale news", "")).toBe(channel);   // (one to an account)
    await expect(joinChannel(ana.id, channel, true)).rejects.toBeInstanceOf(ChannelError);
    await joinChannel(ben.id, channel, true);
    await joinChannel(cat.id, channel, true);
    await muteChannel(cat.id, channel, true);
    const update = await postToChannel(ana.id, "The market moved to the square.");
    expect(await db.notification.count({ where: { userId: ben.id, kind: "CHANNEL_POST", actorId: ana.id } })).toBe(1);
    expect(await db.notification.count({ where: { userId: cat.id, kind: "CHANNEL_POST" } })).toBe(0);
    await expect(reactToUpdate(stranger.id, update, "👍")).rejects.toBeInstanceOf(ChannelError);
    await expect(reactToUpdate(ben.id, update, "💩")).rejects.toBeInstanceOf(ChannelError);
    await reactToUpdate(ben.id, update, "😮");
    await reactToUpdate(cat.id, update, "😮");
    await reactToUpdate(cat.id, update, "👍");   // (one to a person)
    const page = (await channelPage(ana.username, ben.id))!;
    expect(page.channel).toMatchObject({ name: "Lindale news", members: 2 });
    expect(page).toMatchObject({ joined: true, mine: false });
    expect(page.updates[0].reactions).toEqual([{ emoji: "👍", count: 1 }, { emoji: "😮", count: 1 }]);
    expect(page.updates[0].mine).toBe("😮");
    expect((await channelsJoined(ben.id)).map((one) => one.name)).toEqual(["Lindale news"]);
    await db.block.create({ data: { blockerId: ana.id, blockedId: stranger.id } });
    expect(await channelPage(ana.username, stranger.id)).toBeNull();
    await expect(joinChannel(stranger.id, channel, true)).rejects.toBeInstanceOf(ChannelError);
    expect(await channelPage(ana.username, null)).not.toBeNull();
  });
});

describe("communities", () => {
  it("are posted in by their members, are in their Following feeds, and are looked after by their admins", async () => {
    resetLimits();
    const ana = await person("ana");
    const ben = await person("ben");
    const cat = await person("cat");
    const slug = await startCommunity(ana.id, { name: "Lindale Neighbours!", about: "What is happening on our streets" });
    expect(slug).toBe("lindale-neighbours");
    expect(await startCommunity(ben.id, { name: "Lindale neighbours" })).toBe("lindale-neighbours-2");
    const { community } = (await communityPage(slug, null))!;
    await expect(report(ben.id, "Lindale", { communityId: community.id })).rejects.toThrow(/Join the community/);
    await joinCommunity(ben.id, community.id, true);
    await joinCommunity(cat.id, community.id, true);
    const id = await report(ben.id, "Lindale", { communityId: community.id });
    const shown = (await communityPage(slug, cat.id))!;
    expect([shown.member, shown.admin, shown.community.members]).toEqual([true, false, 3]);
    expect(shown.posts.map((post) => post.id)).toEqual([id]);
    expect(shown.posts[0].community?.name).toBe("Lindale Neighbours!");
    expect((await feed({ tab: "following", viewerId: cat.id })).posts.map((post) => post.id)).toContain(id);

    await expect(takeOutOfCommunity(cat.id, id)).rejects.toBeInstanceOf(CommunityError);
    await expect(manageMember(cat.id, community.id, ben.id, "out")).rejects.toBeInstanceOf(CommunityError);
    await expect(joinCommunity(ana.id, community.id, false)).rejects.toThrow(/another member an admin/);
    await manageMember(ana.id, community.id, cat.id, "admin");
    await joinCommunity(ana.id, community.id, false);
    await takeOutOfCommunity(cat.id, id);
    const post = await db.post.findUniqueOrThrow({ where: { id } });
    expect([post.communityId, post.removedAt]).toEqual([null, null]);
    await manageMember(cat.id, community.id, ben.id, "out");
    expect((await communityPage(slug, ben.id))!.member).toBe(false);
  });
  it("do not say where a report was made while its place is held back", async () => {
    resetLimits();
    const ana = await person("ana");
    const reader = await person("reader");
    const slug = await startCommunity(ana.id, { name: "Quiet corner" });
    const { community } = (await communityPage(slug, null))!;
    const id = await report(ana.id, "Lindale", { communityId: community.id, placeDelay: 60 });
    expect((await communityPage(slug, reader.id))!.posts).toEqual([]);
    const card = (await feed({ tab: "breaking", viewerId: reader.id })).posts.find((post) => post.id === id)!;
    expect(card.community).toBeNull();
  });
});

describe("finding friends", () => {
  it("finds only people who chose it, by a fingerprint, never oneself or across a block", async () => {
    resetLimits();
    const ana = await person("ana");
    const open = await person("open");
    const closed = await person("closed");
    const blocked = await person("blocked");
    await setFindable(open.id, true);
    await setFindable(blocked.id, true);
    await setFindable(ana.id, true);
    await db.block.create({ data: { blockerId: blocked.id, blockedId: ana.id } });
    await follow(ana.id, open.id);
    const found = await findByFingerprints(ana.id, [open.email, closed.email, blocked.email, ana.email, "not a fingerprint"].map((email) => (email.includes("@") ? emailFingerprint(email.toUpperCase()) : email)));
    expect(found.map((one) => [one.username, one.following])).toEqual([[open.username, true]]);
    expect(JSON.stringify(found)).not.toContain("@example.test");
    await setFindable(open.id, false);
    expect((await db.user.findUniqueOrThrow({ where: { id: open.id } })).emailHash).toBeNull();
    expect(await findByFingerprints(ana.id, [emailFingerprint(open.email)])).toEqual([]);
  });
});
