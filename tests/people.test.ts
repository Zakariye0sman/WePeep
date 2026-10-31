// What protects people from each other and from programs, and what each person decides for themselves: the brakes on
// flooding (lib/moderation/limits.ts, lib/moderation/spam.ts), which notifications a person gets (lib/notifications/index.ts), who may reply to
// their posts (lib/posts/replies.ts), message requests and each person's own view of a conversation (lib/messages/index.ts),
// their profile picture and privacy choices (lib/accounts/profile.ts), and the copy of their data (lib/accounts/export.ts).
// Against a real (temporary) database. Places and people are fictional.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-people-"));
delete process.env.C2PA_SIGN_CERT;
delete process.env.C2PA_SIGN_KEY;
const { db } = await import("@/lib/db");
const { RULES, LimitError, NEW_ACCOUNT_HOURS, addressKey, allowed, isNewAccount, limitFor, resetLimits, take } = await import("@/lib/moderation/limits");
const { SAME_MESSAGE_CONVERSATIONS, SAME_SHORT_POST_TIMES, sameWords } = await import("@/lib/moderation/spam");
const { ALWAYS_TOLD, NOTIFICATION_CHOICES, isMuted, mentionsIn, mutedChoices, notificationsFor, notify, setMutedNotifications } = await import("@/lib/notifications");
const { POSTS_PER_HOUR, createPost } = await import("@/lib/posts/create");
const { whyNotReply } = await import("@/lib/posts/replies");
const { toggleFollow, toggleLike } = await import("@/lib/posts/votes");
const { REQUEST_MESSAGES_MAX, acceptRequest, clearConversation, conversationsFor, declineRequest, requestCount, sendMessage, setBlocked, setMuted, startGroup, thread, unreadCount } = await import("@/lib/messages");
const { ProfileError, removeAvatar, setAvatar, setPrivacy } = await import("@/lib/accounts/profile");
const { exportData } = await import("@/lib/accounts/export");
const { search } = await import("@/lib/search");
const { housekeeping } = await import("@/lib/site/housekeeping");
const { saveUpload } = await import("@/lib/media/upload");
const { LISTENERS_MAX, isHere, listen, tell } = await import("@/lib/notifications/live");

const HOUR = 3_600_000;
let made = 0;
/** Someone with an account (made a week ago, unless said otherwise: a new account is held to less). */
async function person(name: string, data: Record<string, unknown> = {}): Promise<string> {
  made += 1;
  const username = `${name}_${made}`;
  return (await db.user.create({ data: { email: `${username}@example.test`, username, createdAt: new Date(Date.now() - 7 * 24 * HOUR), ...data } as never, select: { id: true } })).id;
}
const usernameOf = async (id: string) => (await db.user.findUniqueOrThrow({ where: { id }, select: { username: true } })).username!;
const follow = (followerId: string, userId: string) => db.follow.create({ data: { followerId, userId } });
const photo = (shade = 40) => sharp({ create: { width: 48, height: 32, channels: 3, background: { r: shade, g: 90, b: 60 } } }).jpeg().toBuffer();
const told = (userId: string, kind: string) => db.notification.count({ where: { userId, kind: kind as never } });
let words = 0;
/** A report with words of its own (the same words posted again are another matter, tested below). */
const report = (authorId: string, extra: Record<string, unknown> = {}) => {
  words += 1;
  return createPost(authorId, { type: "REPORT", headline: `Water main burst on Fen Lane, report ${words}`, body: `The road is closed between the two bridges, as seen at ${words} minutes past.`, ...extra });
};
const reply = (authorId: string, parentId: string, body: string, extra: Record<string, unknown> = {}) => createPost(authorId, { type: "DEBATE", parentId, body, ...extra });

describe("how much one person may do in a stretch of time", () => {
  it("is counted in a window that moves on: at the limit nothing more is counted, and later it is", () => {
    const { max, perMs } = RULES.repost;
    for (let done = 0; done < max; done += 1) expect(allowed("repost", "someone", { now: 1000 + done })).toBe(true);
    expect(allowed("repost", "someone", { now: 2000 })).toBe(false);
    expect(allowed("repost", "someone else", { now: 2000 })).toBe(true);   // (each person is counted alone)
    expect(allowed("like", "someone", { now: 2000 })).toBe(true);          // (and each kind of thing)
    expect(allowed("repost", "someone", { now: 1000 + perMs })).toBe(true);   // (the first of them is an hour old: there is room)
  });

  it("says why, in words the person can act on", () => {
    for (let done = 0; done < RULES.exportData.max; done += 1) take("exportData", "someone");
    expect(() => take("exportData", "someone")).toThrow(LimitError);
    expect(() => take("exportData", "someone")).toThrow(/three times today/);
  });

  it("is a third as much for an account made today, and never nothing", () => {
    const now = Date.now();
    const today = new Date(now - HOUR), lastWeek = new Date(now - 7 * 24 * HOUR);
    expect([isNewAccount(today, now), isNewAccount(lastWeek, now), isNewAccount(new Date(now - NEW_ACCOUNT_HOURS * HOUR - 1), now)]).toEqual([true, false, false]);
    expect([limitFor(60, today, now), limitFor(60, lastWeek, now), limitFor(2, today, now), limitFor(60, null, now)]).toEqual([20, 60, 1, 60]);
    for (let done = 0; done < 33; done += 1) expect(allowed("follow", "newcomer", { createdAt: today, now })).toBe(true);
    expect(allowed("follow", "newcomer", { createdAt: today, now })).toBe(false);
  });

  it("counts a connection before anyone is signed in, without keeping its address", () => {
    const from = (address: string) => addressKey({ get: (name) => (name === "cf-connecting-ip" ? address : null) });
    expect(from("203.0.113.7")).toBe(from("203.0.113.7"));
    expect(from("203.0.113.7")).not.toBe(from("203.0.113.8"));
    expect(from("203.0.113.7")).not.toContain("203");
    expect(addressKey({ get: () => null })).toBeNull();
    // (the last address: those before it are whatever the sender wrote)
    expect(addressKey({ get: (name) => (name === "x-forwarded-for" ? "198.51.100.4, 10.0.0.1" : null) })).toBe(addressKey({ get: (name) => (name === "x-real-ip" ? "10.0.0.1" : null) }));
  });
});

describe("a flood of posts", () => {
  it("is stopped as a burst: a person does not write sixteen posts in a minute", async () => {
    const ana = await person("ana");
    for (let done = 0; done < RULES.postBurst.max; done += 1) await report(ana);
    await expect(report(ana)).rejects.toThrow(/posting very quickly/);
    resetLimits();   // (a minute later)
    await expect(report(ana)).resolves.toBeTruthy();
  });

  it("is stopped at a third of the hour's allowance for an account made today", async () => {
    const newcomer = await person("newcomer", { createdAt: new Date() }), regular = await person("regular");
    const posted = (authorId: string, count: number) => db.post.createMany({ data: Array.from({ length: count }, (_, index) => ({ type: "REPORT" as const, authorId, headline: `Earlier report ${index}`, body: `Words of their own, ${index}.` })) });
    await posted(newcomer, POSTS_PER_HOUR / 3);
    await posted(regular, POSTS_PER_HOUR / 3);
    await expect(report(newcomer)).rejects.toThrow(/posted a lot in the last hour/);
    await expect(report(regular)).resolves.toBeTruthy();
  });

  it("is told from a person by its words: the same ones again and again are refused, a few short words are not", async () => {
    expect(sameWords("  The road IS closed!! ")).toBe(sameWords("the road is closed"));
    const ana = await person("ana"), ben = await person("ben");
    const same = { type: "REPORT", headline: "Buy cheap watches", body: "The best prices in town are at this address, come today." };
    await createPost(ana, same);
    await createPost(ana, same);
    await expect(createPost(ana, same)).rejects.toThrow(/just posted this/);
    await expect(createPost(ben, same)).resolves.toBeTruthy();                                   // (someone else saying it is someone else)
    await expect(createPost(ana, { ...same, headline: "Another matter" })).resolves.toBeTruthy();   // (other words are another post)
    // "Thanks" to several people is what anyone says
    const thread = await report(ben);
    for (let said = 0; said < SAME_SHORT_POST_TIMES; said += 1) await reply(ana, thread.id, "Thanks!");
    await expect(reply(ana, thread.id, "thanks")).rejects.toThrow(/just posted this/);
  });

  it("never counts a post with a file as the same as another: three clips of one event may have one caption", async () => {
    const ana = await person("ana");
    for (const shade of [10, 20, 30, 40]) {
      const file = await saveUpload(ana, await photo(shade));
      await expect(createPost(ana, { type: "FOOTAGE", headline: "Fire on Mill Street", body: "Smoke from the old warehouse, seen from the bridge.", mediaIds: [file.id] })).resolves.toBeTruthy();
    }
  });
});

describe("what a person is told about", () => {
  it("is theirs to choose, kind by kind, except what concerns the account itself", async () => {
    expect(mutedChoices("LIKE,nonsense,REPOST")).toEqual(["LIKE", "REPOST"]);
    expect([isMuted("LIKE", "LIKE"), isMuted("REPLY", "LIKE"), isMuted("CHALLENGE", "EVIDENCE"), isMuted("EVIDENCE_AGAINST", "EVIDENCE")]).toEqual([true, false, true, true]);
    for (const kind of ALWAYS_TOLD) expect(isMuted(kind, NOTIFICATION_CHOICES.map((choice) => choice.key).join(",")), kind).toBe(false);

    const ana = await person("ana"), ben = await person("ben");
    await setMutedNotifications(ana, ["LIKE", "not a kind"]);
    expect((await db.user.findUniqueOrThrow({ where: { id: ana } })).mutedNotifications).toBe("LIKE");
    expect(await notify({ userId: ana, kind: "LIKE", actorId: ben })).toBe(false);
    expect(await notify({ userId: ana, kind: "FOLLOW", actorId: ben })).toBe(true);
    expect(await notify({ userId: ana, kind: "SIGN_IN" })).toBe(true);
    await setMutedNotifications(ana, NOTIFICATION_CHOICES.map((choice) => choice.key));
    expect(await notify({ userId: ana, kind: "ACCOUNT", detail: "A copy of your data was downloaded" })).toBe(true);
    expect(await notify({ userId: ana, kind: "REPLY", actorId: ben })).toBe(false);
    expect(await notify({ userId: ana, kind: "LIKE", actorId: ana })).toBe(false);   // (never of their own doing)
  });

  it("tells of a like, and of a follow, once: taken back and made again is not news", async () => {
    const ana = await person("ana"), ben = await person("ben");
    const post = await report(ana);
    for (let times = 0; times < 5; times += 1) await toggleLike(ben, post.id);   // (liked, taken back, liked...)
    for (let times = 0; times < 5; times += 1) await toggleFollow(ben, { userId: ana });
    await toggleLike(ana, post.id);   // (their own like tells nobody)
    expect([await told(ana, "LIKE"), await told(ana, "FOLLOW")]).toEqual([1, 1]);
  });

  it("is never what someone they blocked did", async () => {
    const ana = await person("ana"), pest = await person("pest");
    const post = await report(ana);
    await setBlocked(ana, pest, true);
    await toggleLike(pest, post.id);
    await toggleFollow(pest, { userId: ana });
    expect(await db.notification.count({ where: { userId: ana, kind: { not: "FIRST_REPORT" } } })).toBe(0);
  });

  it("finds the people a text mentions: a name after @, not an email address, each once", () => {
    expect(mentionsIn("Seen by @ana_1 and @Ben_2. Write to press@example.org, or to @ab (too short), @ana_1 again; (@cara_x)")).toEqual(["ana_1", "ben_2", "cara_x"]);
    expect(mentionsIn("no one here")).toEqual([]);
    expect(mentionsIn(Array.from({ length: 30 }, (_, index) => `@person_${index}`).join(" "))).toHaveLength(10);
  });

  it("tells someone they were mentioned, as they allow: anyone, only people they follow, or nobody", async () => {
    const ana = await person("ana"), open = await person("open"), choosy = await person("choosy", { mentionsFrom: "FOLLOWING" }), closed = await person("closed", { mentionsFrom: "NOBODY" }), known = await person("known");
    await follow(choosy, known);   // (choosy follows known, not ana)
    const names = `@${await usernameOf(open)} @${await usernameOf(choosy)} @${await usernameOf(closed)} @${await usernameOf(ana)}`;
    await report(ana, { body: `Can anyone confirm this? ${names}` });
    expect([await told(open, "MENTION"), await told(choosy, "MENTION"), await told(closed, "MENTION"), await told(ana, "MENTION")]).toEqual([1, 0, 0, 0]);
    await report(known, { body: `And from here: ${names}` });
    expect([await told(open, "MENTION"), await told(choosy, "MENTION"), await told(closed, "MENTION")]).toEqual([2, 1, 0]);
    // someone replied to is told of the reply, not also of being mentioned in it
    const post = await report(open);
    await reply(ana, post.id, `@${await usernameOf(open)} is this still so?`);
    expect([await told(open, "REPLY"), await told(open, "MENTION")]).toEqual([1, 2]);
  });

  it("says what happened in words, and leads to the right place", async () => {
    const ana = await person("ana"), ben = await person("ben");
    const post = await report(ana);
    await toggleLike(ben, post.id);
    await notify({ userId: ana, kind: "SIGN_IN" });
    await notify({ userId: ana, kind: "ACCOUNT", detail: "A copy of your data was downloaded" });
    const shown = await notificationsFor(ana);
    const of = (kind: string) => shown.find((note) => note.kind === kind)!;
    expect(of("LIKE")).toMatchObject({ text: `@${await usernameOf(ben)} liked your post`, href: `/post/${post.id}` });
    expect(of("SIGN_IN")).toMatchObject({ href: "/settings#settings-account", detail: null });
    expect(of("SIGN_IN").text).toMatch(/signed in to.*sign out everywhere/i);
    expect(of("ACCOUNT")).toMatchObject({ text: "A copy of your data was downloaded", detail: null, href: "/settings#settings-account" });
  });
});

describe("who may reply to a post", () => {
  it("is the choice of whoever started the thread; a challenge with evidence is never shut out by it", async () => {
    const author = await person("author", { repliesFrom: "FOLLOWING" }), friend = await person("friend"), stranger = await person("stranger");
    await follow(author, friend);
    const post = await report(author, { body: "The bridge was closed at six this morning.", claims: [{ start: 0, end: 42, evidence: [] }] });
    await expect(reply(stranger, post.id, "Are you sure?")).rejects.toThrow(/only takes replies from people they follow/);
    await expect(reply(friend, post.id, "I saw it too.")).resolves.toBeTruthy();
    await expect(reply(author, post.id, "More to follow.")).resolves.toBeTruthy();   // (their own thread)
    const claim = await db.claim.findFirstOrThrow({ where: { postId: post.id } });
    await expect(reply(stranger, post.id, "The camera shows cars crossing at seven.", { challenge: { claimId: claim.id, explanation: "The camera log shows vehicles crossing.", evidence: [{ type: "OFFICIAL_RECORD", url: "https://roads.example/log" }] } })).resolves.toBeTruthy();

    await db.user.update({ where: { id: author }, data: { repliesFrom: "NOBODY" } });
    await expect(reply(friend, post.id, "Still closed?")).rejects.toThrow(/turned replies off/);
    expect(await whyNotReply({ replierId: friend, parentAuthorId: author, rootAuthorId: author, challenge: true })).toBeNull();
  });

  it("is never someone the author blocked, whatever they bring", async () => {
    const author = await person("author"), pest = await person("pest");
    const post = await report(author);
    await setBlocked(author, pest, true);
    await expect(reply(pest, post.id, "Me again.")).rejects.toThrow(/cannot reply here/);
    expect(await whyNotReply({ replierId: pest, parentAuthorId: author, rootAuthorId: author, challenge: true })).toBe("You cannot reply here.");
  });
});

describe("a message from someone its reader does not follow", () => {
  it("waits as a request: not in the inbox, not counted as unread, and what came with it is held back", async () => {
    const sender = await person("sender"), reader = await person("reader");
    const picture = await saveUpload(sender, await photo());
    const { conversationId } = await sendMessage(sender, { toUserId: reader, body: "Hello, I have something for you. See https://example.org/page" });
    await sendMessage(sender, { conversationId, mediaId: picture.id });
    expect(await conversationsFor(reader)).toEqual([]);
    expect([await unreadCount(reader), await requestCount(reader), await requestCount(sender)]).toEqual([0, 1, 0]);
    const [request] = await conversationsFor(reader, { box: "requests" });
    expect(request).toMatchObject({ id: conversationId, last: { text: "Sent you something", mine: false } });
    const asked = (await thread(reader, conversationId))!;
    expect(asked).toMatchObject({ pending: true, seenUpTo: null, activity: null, awaiting: null });
    expect(asked.messages.at(-1)).toMatchObject({ photo: null, held: "a photo", body: "" });
    // reading a request tells its sender nothing
    const sent = (await thread(sender, conversationId))!;
    expect(sent).toMatchObject({ pending: false, seenUpTo: null, awaiting: { left: REQUEST_MESSAGES_MAX - 2 } });
    expect((await db.conversationMember.findUniqueOrThrow({ where: { conversationId_userId: { conversationId, userId: reader } } })).lastReadAt).toBeNull();
  });

  it("can be followed by only a few more until it is accepted", async () => {
    const sender = await person("sender"), reader = await person("reader");
    const { conversationId } = await sendMessage(sender, { toUserId: reader, body: "One." });
    for (let more = 1; more < REQUEST_MESSAGES_MAX; more += 1) await sendMessage(sender, { conversationId, body: `And ${more} more.` });
    await expect(sendMessage(sender, { conversationId, body: "Are you there?" })).rejects.toThrow(/not answered your request yet/);
    await acceptRequest(reader, conversationId);
    await expect(sendMessage(sender, { conversationId, body: "Thank you for accepting." })).resolves.toBeTruthy();
    expect((await conversationsFor(reader)).map((summary) => summary.id)).toEqual([conversationId]);
    expect([await requestCount(reader), await unreadCount(reader)]).toEqual([0, REQUEST_MESSAGES_MAX + 1]);
    expect((await thread(reader, conversationId))!.pending).toBe(false);
  });

  it("is accepted by answering it, and goes straight to the inbox of someone who follows the sender", async () => {
    const sender = await person("sender"), reader = await person("reader"), fan = await person("fan");
    const { conversationId } = await sendMessage(sender, { toUserId: reader, body: "A question for you." });
    await sendMessage(reader, { conversationId, body: "Go on." });
    expect((await thread(reader, conversationId))!.pending).toBe(false);
    await follow(fan, sender);
    await sendMessage(sender, { toUserId: fan, body: "Hello." });
    expect([await requestCount(fan), await unreadCount(fan)]).toEqual([0, 1]);
  });

  it("can be declined: it goes, and the sender cannot write again unless written to", async () => {
    const sender = await person("sender"), reader = await person("reader");
    const { conversationId } = await sendMessage(sender, { toUserId: reader, body: "Buy my course." });
    await declineRequest(reader, conversationId);
    expect([await conversationsFor(reader), await conversationsFor(reader, { box: "requests" })]).toEqual([[], []]);
    await expect(sendMessage(sender, { conversationId, body: "Hello?" })).rejects.toThrow("This person is not taking messages.");   // (not told they were declined)
    await expect(sendMessage(sender, { toUserId: reader, body: "Hello?" })).rejects.toThrow("This person is not taking messages.");
    // the person who declined can change their mind by writing: what was sent before stays gone for them
    await sendMessage(reader, { toUserId: sender, body: "On second thoughts, tell me more." });
    expect((await thread(reader, conversationId))!.messages.map((message) => message.body)).toEqual(["On second thoughts, tell me more."]);
    await expect(sendMessage(sender, { conversationId, body: "Gladly." })).resolves.toBeTruthy();
    await expect(declineRequest(reader, conversationId)).rejects.toThrow(/already accepted/);
  });

  it("is a request in a group too: being added by someone you do not follow", async () => {
    const starter = await person("starter"), fan = await person("fan"), other = await person("other");
    await follow(fan, starter);
    const { conversationId } = await startGroup(starter, { userIds: [fan, other], title: "Flood watch", body: "Welcome." });
    expect([(await conversationsFor(fan)).length, await requestCount(fan), (await conversationsFor(other)).length, await requestCount(other)]).toEqual([1, 0, 0, 1]);
    await declineRequest(other, conversationId);   // (declining a group is leaving it)
    expect(await thread(other, conversationId)).toBeNull();
    expect((await thread(starter, conversationId))!.members.map((member) => member.id)).toEqual([fan]);
  });
});

describe("each person's own view of a conversation", () => {
  /** Two people who follow each other, with a conversation between them. */
  async function talking() {
    const ana = await person("ana"), ben = await person("ben");
    await follow(ana, ben);
    await follow(ben, ana);
    const { conversationId, messageId } = await sendMessage(ana, { toUserId: ben, body: "Did you see the notice about the bridge?" });
    return { ana, ben, conversationId, messageId };
  }

  it("shows that a message was seen only when both people allow it", async () => {
    const { ana, ben, conversationId } = await talking();
    expect((await thread(ana, conversationId))!.seenUpTo).toBeNull();       // (not read yet)
    await thread(ben, conversationId);
    const seen = (await thread(ana, conversationId))!.seenUpTo;
    expect(seen && new Date(seen).getTime()).toBeGreaterThan(Date.now() - 60_000);
    await setPrivacy(ben, { showPlace: true, searchable: true, repliesFrom: "EVERYONE", mentionsFrom: "EVERYONE", readReceipts: false, showActive: true, showFollows: true });
    expect((await thread(ana, conversationId))!.seenUpTo).toBeNull();       // (he hides his)
    await sendMessage(ben, { conversationId, body: "I did." });
    await thread(ana, conversationId);
    expect((await thread(ben, conversationId))!.seenUpTo).toBeNull();       // (and so does not see hers)
  });

  it("shows when someone was last here only when both allow it, and that they are here now while they have it open", async () => {
    const { ana, ben, conversationId } = await talking();
    await sendMessage(ben, { conversationId, body: "Yes." });
    const at = new Date(Date.now() - 5 * 60_000);
    await db.user.update({ where: { id: ben }, data: { lastActiveAt: at } });
    expect((await thread(ana, conversationId))!.activity).toEqual({ now: false, at: at.toISOString() });
    const stop = listen(ben, () => undefined)!;
    expect([isHere(ben), (await thread(ana, conversationId))!.activity?.now]).toEqual([true, true]);
    stop();
    expect(isHere(ben)).toBe(false);
    await db.user.update({ where: { id: ana }, data: { showActive: false } });
    expect((await thread(ana, conversationId))!.activity).toBeNull();
    expect((await thread(ben, conversationId))!.activity).toBeNull();
  });

  it("can be muted: it stops counting among their unread messages, and only theirs", async () => {
    const { ana, ben, conversationId } = await talking();
    await setMuted(ben, conversationId, true);
    await sendMessage(ana, { conversationId, body: "Are you there?" });
    expect(await unreadCount(ben)).toBe(0);
    expect((await conversationsFor(ben))[0]).toMatchObject({ muted: true, unread: 2 });
    expect((await thread(ben, conversationId))!.muted).toBe(true);
    await setMuted(ben, conversationId, false);
    await sendMessage(ana, { conversationId, body: "Hello?" });
    expect([await unreadCount(ben), (await thread(ana, conversationId))!.muted]).toEqual([1, false]);
    await expect(setMuted(await person("cara"), conversationId, true)).rejects.toThrow(/not yours/);
  });

  it("can be deleted from their own inbox: gone for them until something new is said, kept by the other", async () => {
    const { ana, ben, conversationId } = await talking();
    await sendMessage(ben, { conversationId, body: "I did. It says Friday." });
    await clearConversation(ben, conversationId);
    expect(await conversationsFor(ben)).toEqual([]);
    expect((await thread(ben, conversationId))!.messages).toEqual([]);
    expect((await thread(ana, conversationId))!.messages).toHaveLength(2);
    expect((await conversationsFor(ben, { query: "bridge" }))).toEqual([]);   // (nor found by looking for it)
    await sendMessage(ana, { conversationId, body: "It has moved to Monday." });
    expect((await conversationsFor(ben))[0]).toMatchObject({ id: conversationId, unread: 1, last: { text: "It has moved to Monday." } });
    expect((await thread(ben, conversationId))!.messages.map((message) => message.body)).toEqual(["It has moved to Monday."]);
  });

  it("can answer one message in particular, of the same conversation", async () => {
    const { ana, ben, conversationId, messageId } = await talking();
    const elsewhere = await sendMessage(ana, { toUserId: await person("cara"), body: "Another conversation." });
    await sendMessage(ben, { conversationId, body: "Yes, on the way home.", replyToId: messageId });
    await sendMessage(ben, { conversationId, body: "And this answers nothing here.", replyToId: elsewhere.messageId });
    const [, answer, stray] = (await thread(ana, conversationId))!.messages;
    expect(answer.replyTo).toEqual({ id: messageId, from: `@${await usernameOf(ana)}`, mine: true, text: "Did you see the notice about the bridge?" });
    expect(stray.replyTo).toBeNull();
  });

  it("can be looked for: by who it is with, or by what was said", async () => {
    const { ana, ben, conversationId } = await talking();
    const cara = await person("cara");
    await follow(cara, ana);
    await sendMessage(ana, { toUserId: cara, body: "Lunch on Thursday?" });
    const name = await usernameOf(ben);
    expect((await conversationsFor(ana, { query: name })).map((summary) => [summary.id, summary.found])).toEqual([[conversationId, null]]);
    expect((await conversationsFor(ana, { query: "NOTICE about" })).map((summary) => [summary.id, summary.found])).toEqual([[conversationId, "Did you see the notice about the bridge?"]]);
    expect(await conversationsFor(ana, { query: "no such words anywhere" })).toEqual([]);
    expect(await conversationsFor(ana)).toHaveLength(2);
  });

  it("is not a place to send the same words to one person after another", async () => {
    const sender = await person("sender");
    const pitch = "Join my new channel today for the best local tips.";
    for (let sent = 0; sent < SAME_MESSAGE_CONVERSATIONS; sent += 1) await sendMessage(sender, { toUserId: await person("reader"), body: pitch });
    await expect(sendMessage(sender, { toUserId: await person("reader"), body: `${pitch.toUpperCase()}!!` })).rejects.toThrow(/same message to several people/);
    await expect(sendMessage(sender, { toUserId: await person("reader"), body: "Hello" })).resolves.toBeTruthy();
  });
});

describe("a profile picture", () => {
  it("is one of the person's own pictures, takes the place of the one before, and can be taken off", async () => {
    const ana = await person("ana"), ben = await person("ben");
    const [first, second, his] = [await saveUpload(ana, await photo(10)), await saveUpload(ana, await photo(20)), await saveUpload(ben, await photo(30))];
    await setAvatar(ana, first.id);
    expect((await db.user.findUniqueOrThrow({ where: { id: ana } })).avatarId).toBe(first.id);
    await expect(setAvatar(ana, his.id)).rejects.toThrow(ProfileError);                 // (not hers)
    await expect(setAvatar(ben, first.id)).rejects.toThrow(/not available/);          // (nor his to take)
    await setAvatar(ana, second.id);
    expect(await db.mediaAsset.findUnique({ where: { id: first.id } })).toBeNull();     // (the old one is deleted, not kept)
    await removeAvatar(ana);
    expect([(await db.user.findUniqueOrThrow({ where: { id: ana } })).avatarId, await db.mediaAsset.findUnique({ where: { id: second.id } })]).toEqual([null, null]);
    // a picture already in a post is not also a profile picture
    const used = await saveUpload(ana, await photo(40));
    await createPost(ana, { type: "FOOTAGE", headline: "The quay this morning", body: "Taken from the bridge.", mediaIds: [used.id] });
    await expect(setAvatar(ana, used.id)).rejects.toThrow(/not available/);
  });

  it("is not tidied away as an upload nobody used", async () => {
    const ana = await person("ana");
    const [kept, stray] = [await saveUpload(ana, await photo(50)), await saveUpload(ana, await photo(60))];
    await setAvatar(ana, kept.id);
    await db.mediaAsset.updateMany({ where: { id: { in: [kept.id, stray.id] } }, data: { createdAt: new Date(Date.now() - 48 * HOUR) } });
    expect((await housekeeping()).uploads).toBe(1);
    expect([Boolean(await db.mediaAsset.findUnique({ where: { id: kept.id } })), Boolean(await db.mediaAsset.findUnique({ where: { id: stray.id } }))]).toEqual([true, false]);
  });
});

describe("privacy choices", () => {
  it("are saved together, and only as real choices", async () => {
    const ana = await person("ana");
    await setPrivacy(ana, { showPlace: false, searchable: false, repliesFrom: "FOLLOWING", mentionsFrom: "NOBODY", readReceipts: false, showActive: false, showFollows: false });
    expect(await db.user.findUniqueOrThrow({ where: { id: ana }, select: { showPlace: true, searchable: true, repliesFrom: true, mentionsFrom: true, readReceipts: true, showActive: true, showFollows: true } })).toEqual({ showPlace: false, searchable: false, repliesFrom: "FOLLOWING", mentionsFrom: "NOBODY", readReceipts: false, showActive: false, showFollows: false });
    await expect(setPrivacy(ana, { showPlace: true, searchable: true, repliesFrom: "FRIENDS", mentionsFrom: "EVERYONE", readReceipts: true, showActive: true, showFollows: true })).rejects.toThrow(ProfileError);
  });

  it("keep someone who asked not to be found out of a search for people; their posts are public like anyone's", async () => {
    const hidden = await person("quietreporter", { searchable: false }), found = await person("quietneighbour");
    await report(hidden, { headline: "Quietreporter's own report of the fair" });
    const results = await search("quiet");
    expect(results.people.map((one) => one.id)).toEqual([found]);
    expect(results.posts.map((post) => post.headline)).toContain("Quietreporter's own report of the fair");
  });
});

describe("a copy of a person's data", () => {
  it("has what is theirs, and nothing that is someone else's", async () => {
    const ana = await person("ana", { bio: "Reports from the harbour.", displayName: "Ana" }), ben = await person("ben");
    await follow(ana, ben);
    await follow(ben, ana);
    const post = await report(ana, { body: "The ferry did not run today." });
    const { conversationId } = await sendMessage(ana, { toUserId: ben, body: "From me to him." });
    await sendMessage(ben, { conversationId, body: "From him to me: his words, not mine." });
    await toggleLike(ana, (await report(ben)).id);
    await setMutedNotifications(ana, ["LIKE"]);

    const copy = (await exportData(ana, "https://prosophic.example"))!;
    expect(copy.account).toMatchObject({ username: await usernameOf(ana), displayName: "Ana", about: "Reports from the harbour." });
    expect(copy.account.email).toMatch(/^ana_\d+@example\.test$/);
    expect(copy.choices).toMatchObject({ whoMayMessageYou: "EVERYONE", notificationsSwitchedOff: ["LIKE"], othersSeeWhenYouHaveReadAMessage: true });
    expect(copy.posts.map((one) => [one.address, one.text])).toEqual([[`https://prosophic.example/post/${post.id}`, "The ferry did not run today."]]);
    expect(copy.messagesYouSent.map((message) => [message.to, message.text])).toEqual([[`@${await usernameOf(ben)}`, "From me to him."]]);
    expect(copy.following.map((one) => one.person)).toEqual([`@${await usernameOf(ben)}`]);
    expect([copy.followers, copy.likesRepostsAndMarks.map((vote) => vote.what)]).toEqual([1, ["LIKE"]]);
    const whole = JSON.stringify(copy);
    expect(whole).not.toContain("his words, not mine");
    expect(whole).not.toMatch(/ben_\d+@example\.test/);   // (he is named by his username, as on the site; his address is his)
    expect(await exportData("no-such-person", "https://prosophic.example")).toBeNull();
  });
});

describe("telling the pages a person has open", () => {
  it("reaches each of them, only them, and nobody once they have gone", () => {
    const heard: string[] = [];
    const stopOne = listen("ana", (event) => heard.push(`one:${event.what}`))!;
    const stopTwo = listen("ana", (event) => heard.push(`two:${event.what}`))!;
    listen("ben", (event) => heard.push(`ben:${event.what}`));
    tell("ana", { what: "message", conversationId: "c1" });
    tell(["ana", "ben", "nobody"], { what: "notification" });
    stopOne();
    tell("ana", { what: "read" });
    expect(heard).toEqual(["one:message", "two:message", "one:notification", "two:notification", "ben:notification", "two:read"]);
    stopTwo();
    expect([isHere("ana"), isHere("ben")]).toEqual([false, true]);
  });

  it("turns away one person's ninth page, so that nobody can hold the server's connections", () => {
    const stops = Array.from({ length: LISTENERS_MAX }, () => listen("ana", () => undefined));
    expect(stops.every(Boolean)).toBe(true);
    expect(listen("ana", () => undefined)).toBeNull();
    stops[0]!();
    expect(listen("ana", () => undefined)).not.toBeNull();
  });
});
