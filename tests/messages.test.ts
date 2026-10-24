// Private messages: who can write to whom, that only the two people in a conversation can read it, sharing a news
// article or a post, blocking, and what goes when a message or an account is deleted. Against a real (temporary)
// database. The people are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { MESSAGE_MAX, MessageError, conversationsFor, deleteMessage, sendMessage, setBlocked, setMessagesFrom, thread, unreadCount, whyNotMessage } = await import("@/lib/messages");
const { toggleFollow } = await import("@/lib/posts/votes");
const { createPost } = await import("@/lib/posts/create");
const { deleteAccount } = await import("@/lib/accounts/deletion");

let made = 0;
const person = async (name: string) => (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}` }, select: { id: true } })).id;
let ana: string, ben: string, cara: string;
beforeAll(async () => {
  [ana, ben, cara] = await Promise.all([person("ana"), person("ben"), person("cara")]);
});

describe("a conversation", () => {
  it("starts with the first message, is one per pair, and can be read only by the two people in it", async () => {
    const first = await sendMessage(ana, { toUserId: ben, body: "Did you see the bridge report?" });
    const second = await sendMessage(ben, { toUserId: ana, body: "I did. The council notice confirms it." });   // the same pair, the other way round
    expect(second.conversationId).toBe(first.conversationId);
    const third = await sendMessage(ana, { conversationId: first.conversationId, body: "Good." });
    expect(third.conversationId).toBe(first.conversationId);
    expect(await db.conversation.count()).toBe(1);

    const forAna = await thread(ana, first.conversationId);
    expect(forAna!.messages.map((message) => [message.mine, message.body])).toEqual([[true, "Did you see the bridge report?"], [false, "I did. The council notice confirms it."], [true, "Good."]]);
    expect(forAna!.other?.id).toBe(ben);
    expect(forAna!.closed).toBeNull();
    expect(await thread(cara, first.conversationId)).toBeNull();          // not hers to read
    await expect(sendMessage(cara, { conversationId: first.conversationId, body: "Let me in." })).rejects.toThrow(/not yours/);
    expect(await conversationsFor(cara)).toEqual([]);
  });

  it("counts what has not been seen, until it is read", async () => {
    const dan = await person("dan"), eve = await person("eve");
    await db.follow.create({ data: { followerId: eve, userId: dan } });   // (she follows him: his messages go to her inbox, not her requests)
    const { conversationId } = await sendMessage(dan, { toUserId: eve, body: "One." });
    await sendMessage(dan, { conversationId, body: "Two." });
    expect([await unreadCount(eve), await unreadCount(dan)]).toEqual([2, 0]);
    const [summary] = await conversationsFor(eve);
    expect(summary).toMatchObject({ id: conversationId, unread: 2, last: { text: "Two.", mine: false } });
    expect(summary.other?.id).toBe(dan);
    await thread(eve, conversationId);                                     // she opens it
    expect(await unreadCount(eve)).toBe(0);
    const reply = await sendMessage(eve, { conversationId, body: "Three." });
    expect(await unreadCount(dan)).toBe(1);
    // a page already showing the conversation asks only for what is new
    const fresh = await thread(dan, conversationId, { after: (await thread(dan, conversationId))!.messages[1].id });
    expect(fresh!.messages.map((message) => message.id)).toEqual([reply.messageId]);
  });

  it("refuses an empty message, one that is too long, and one to nobody", async () => {
    await expect(sendMessage(ana, { toUserId: ben, body: "   " })).rejects.toThrow(/Write something/);
    await expect(sendMessage(ana, { toUserId: ben, body: "x".repeat(MESSAGE_MAX + 1) })).rejects.toThrow(/characters at most/);
    await expect(sendMessage(ana, { body: "Hello?" })).rejects.toBeInstanceOf(MessageError);
    await expect(sendMessage(ana, { toUserId: ana, body: "Hello me." })).rejects.toThrow(/That is you/);
    await expect(sendMessage(ana, { toUserId: "no-such-person", body: "Hello?" })).rejects.toThrow(/not on Prosophic/);
  });
});

describe("who may write to whom", () => {
  it("is each person's choice: everyone, only people they follow, or nobody", async () => {
    const quiet = await person("quiet"), stranger = await person("stranger"), friend = await person("friend");
    await setMessagesFrom(quiet, "FOLLOWING");
    await toggleFollow(quiet, { userId: friend });
    expect(await whyNotMessage(stranger, quiet)).toMatch(/only takes messages from people they follow/);
    expect(await whyNotMessage(friend, quiet)).toBeNull();
    await setMessagesFrom(quiet, "NOBODY");
    expect(await whyNotMessage(friend, quiet)).toMatch(/not taking messages/);
    await expect(sendMessage(friend, { toUserId: quiet, body: "Hello." })).rejects.toThrow(/not taking messages/);

    // someone who has written to you can always be answered
    const { conversationId } = await sendMessage(quiet, { toUserId: stranger, body: "I have a question about your report." });
    await expect(sendMessage(stranger, { conversationId, body: "Go ahead." })).resolves.toBeTruthy();
    await expect(setMessagesFrom(quiet, "FRIENDS_OF_FRIENDS")).rejects.toBeInstanceOf(MessageError);
  });

  it("stops both ways when either blocks the other, without saying who blocked whom", async () => {
    const pest = await person("pest"), target = await person("target");
    const { conversationId } = await sendMessage(pest, { toUserId: target, body: "Hello." });
    await sendMessage(target, { conversationId, body: "Please stop." });
    expect(await setBlocked(target, pest, true)).toBe(true);
    for (const [from, to] of [[pest, target], [target, pest]]) {
      await expect(sendMessage(from, { toUserId: to, body: "Again." })).rejects.toThrow(/not taking messages|blocked/);
    }
    expect(await whyNotMessage(pest, target)).toBe("This person is not taking messages.");
    expect((await thread(target, conversationId))!).toMatchObject({ blockedByMe: true, closed: "You have blocked this person." });
    expect((await thread(pest, conversationId))!).toMatchObject({ blockedByMe: false, closed: "This person is not taking messages." });
    expect(await setBlocked(target, pest, false)).toBe(false);
    await expect(sendMessage(pest, { conversationId, body: "Sorry." })).resolves.toBeTruthy();
  });
});

describe("sharing", () => {
  it("sends a news article as its address, headline and outlet, and a post as a post", async () => {
    const report = await createPost(ana, { type: "REPORT", headline: "Crossing closed", body: "The crossing is closed." });
    await db.follow.upsert({ where: { followerId_userId: { followerId: cara, userId: ana } }, update: {}, create: { followerId: cara, userId: ana } });   // (cara follows ana: an inbox, not a request)
    const { conversationId } = await sendMessage(ana, { toUserId: cara, body: "Worth reading.", share: { kind: "article", url: "https://newsroom.example/story", title: "Harbour bridge reopens", source: "Example Newsroom" } });
    await sendMessage(ana, { conversationId, share: { kind: "post", postId: report.id } });   // a share needs no words
    const seen = (await thread(cara, conversationId))!.messages;
    expect(seen[0]).toMatchObject({ body: "Worth reading.", article: { url: "https://newsroom.example/story", title: "Harbour bridge reopens", source: "Example Newsroom" }, post: null });
    expect(seen[1]).toMatchObject({ body: "", article: null, post: { id: report.id, title: "Crossing closed" } });
    expect((await conversationsFor(cara))[0].last?.text).toBe("Shared a post");
  });

  it("refuses an address that is not a web address, and a post that is not there", async () => {
    for (const url of ["javascript:alert(1)", "not a link", "ftp://example.org/x"]) {
      await expect(sendMessage(ana, { toUserId: cara, share: { kind: "article", url, title: "x" } })).rejects.toBeInstanceOf(MessageError);
    }
    await expect(sendMessage(ana, { toUserId: cara, share: { kind: "post", postId: "missing" } })).rejects.toThrow(/no longer there/);
  });
});

describe("deleting", () => {
  it("lets only the sender delete a message", async () => {
    const { conversationId, messageId } = await sendMessage(ana, { toUserId: ben, body: "I should not have sent this." });
    expect(await deleteMessage(ben, messageId)).toBe(false);
    expect(await deleteMessage(ana, messageId)).toBe(true);
    expect((await thread(ben, conversationId))!.messages.map((message) => message.id)).not.toContain(messageId);
  });

  it("takes a person's messages with their account, and leaves the other person's", async () => {
    const leaving = await person("leaving"), staying = await person("staying");
    const { conversationId } = await sendMessage(leaving, { toUserId: staying, body: "From the one who leaves." });
    await sendMessage(staying, { conversationId, body: "From the one who stays." });
    await deleteAccount(leaving);
    const left = (await thread(staying, conversationId))!;
    expect(left.messages.map((message) => message.body)).toEqual(["From the one who stays."]);
    expect([left.other, left.closed]).toEqual([null, "This person has left Prosophic."]);
    await expect(sendMessage(staying, { conversationId, body: "Anyone there?" })).rejects.toThrow(/has left/);
    expect(await db.message.count({ where: { senderId: leaving } })).toBe(0);
  });
});
