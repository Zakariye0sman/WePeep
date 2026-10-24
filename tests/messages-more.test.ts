// Group conversations, photos in messages, and reporting a message. Against a real (temporary) database and a
// temporary storage folder. The people are fictional; the photos are made by the test.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-messages-storage-"));
const { db } = await import("@/lib/db");
const { GROUP_MAX, addToGroup, conversationsFor, deleteMessage, leaveGroup, mayViewMessagePhoto, sendMessage, setBlocked, setMessagesFrom, startGroup, thread, unreadCount } = await import("@/lib/messages");
const { saveUpload } = await import("@/lib/media/upload");
const { housekeeping, UNPOSTED_UPLOAD_HOURS } = await import("@/lib/site/housekeeping");
const { raiseFlag, resolveFlag } = await import("@/lib/moderation");
const { getStorage } = await import("@/lib/storage");

let made = 0;
const person = async (name: string, role: "USER" | "MODERATOR" = "USER") => (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}`, role }, select: { id: true } })).id;
const photo = async () => sharp({ create: { width: 60, height: 40, channels: 3, background: "#468" } }).jpeg().toBuffer();
let ana: string, ben: string, cara: string, dan: string, mod: string;
beforeAll(async () => {
  [ana, ben, cara, dan, mod] = await Promise.all([person("ana"), person("ben"), person("cara"), person("dan"), person("desk", "MODERATOR")]);
});

describe("a group", () => {
  it("is started with two or more people, read only by its members, and named by its title or its people", async () => {
    const { conversationId } = await startGroup(ana, { userIds: [ben, cara], title: "Bridge report team", body: "Shall we cover the council meeting?" });
    await sendMessage(ben, { conversationId, body: "Yes, I can film it." });
    const forCara = (await thread(cara, conversationId))!;
    expect(forCara).toMatchObject({ isGroup: true, name: "Bridge report team", other: null, closed: null });
    expect(forCara.members.map((member) => member.id).sort()).toEqual([ana, ben].sort());
    expect(forCara.messages.map((message) => [message.from.username?.split("_")[0], message.body])).toEqual([["ana", "Shall we cover the council meeting?"], ["ben", "Yes, I can film it."]]);
    expect(await unreadCount(cara)).toBe(0);   // (she has just read it)
    expect(await thread(dan, conversationId)).toBeNull();
    await expect(sendMessage(dan, { conversationId, body: "Let me in." })).rejects.toThrow(/not yours/);

    const untitled = await startGroup(cara, { userIds: [ana, ben], body: "Another one." });
    expect((await conversationsFor(cara)).find((summary) => summary.id === untitled.conversationId)!.name).toMatch(/^@ana_\d+, @ben_\d+$/);
  });

  it("needs two other people, and cannot bring in anyone not taking messages from its starter", async () => {
    await expect(startGroup(ana, { userIds: [ben], body: "Just us?" })).rejects.toThrow(/at least two other people/);
    await expect(startGroup(ana, { userIds: [ben, ben, ana], body: "Duplicates." })).rejects.toThrow(/at least two other people/);
    await setMessagesFrom(dan, "NOBODY");
    await expect(startGroup(ana, { userIds: [ben, dan], body: "Hello all." })).rejects.toThrow(/is not taking messages/);
    await setMessagesFrom(dan, "EVERYONE");
    await setBlocked(cara, ana, true);
    await expect(startGroup(ana, { userIds: [ben, cara], body: "Hello all." })).rejects.toThrow(/is not taking messages/);
    await setBlocked(cara, ana, false);
    const many = await Promise.all(Array.from({ length: GROUP_MAX }, (_, n) => person(`crowd${n}`)));
    await expect(startGroup(ana, { userIds: many, body: "Everyone!" })).rejects.toThrow(/at most/);
  });

  it("can have people added and can be left; a group nobody is left in is gone", async () => {
    const { conversationId } = await startGroup(ana, { userIds: [ben, cara], body: "Start." });
    await addToGroup(ben, conversationId, dan);
    await expect(addToGroup(ben, conversationId, dan)).rejects.toThrow(/already in/);
    await expect(addToGroup(dan, "no-such-group", ana)).rejects.toThrow(/not yours/);
    expect((await thread(dan, conversationId))!.messages.map((message) => message.body)).toEqual(["Start."]);
    for (const member of [ana, ben, cara]) await leaveGroup(member, conversationId);
    expect(await thread(ana, conversationId)).toBeNull();
    await leaveGroup(dan, conversationId);
    expect(await db.conversation.findUnique({ where: { id: conversationId } })).toBeNull();
  });

  it("hides the messages of someone you blocked, and does not count them as unread", async () => {
    const { conversationId } = await startGroup(ana, { userIds: [ben, cara], body: "Hi." });
    await setBlocked(cara, ben, true);
    await sendMessage(ben, { conversationId, body: "From ben." });
    await sendMessage(ana, { conversationId, body: "From ana." });
    expect((await thread(cara, conversationId))!.messages.map((message) => message.body)).toEqual(["Hi.", "From ana."]);
    expect((await thread(ana, conversationId))!.messages.map((message) => message.body)).toEqual(["Hi.", "From ben.", "From ana."]);
    await setBlocked(cara, ben, false);
  });
});

describe("a photo in a message", () => {
  it("can be sent once, is seen only by the people in the conversation, and stays until the message goes", async () => {
    const picture = await saveUpload(ana, await photo());
    await db.follow.upsert({ where: { followerId_userId: { followerId: ben, userId: ana } }, update: {}, create: { followerId: ben, userId: ana } });   // (ben follows ana: an inbox, not a request)
    await expect(sendMessage(ben, { toUserId: ana, mediaId: picture.id })).rejects.toThrow(/not available/);   // not his
    const { conversationId, messageId } = await sendMessage(ana, { toUserId: ben, mediaId: picture.id });
    await expect(sendMessage(ana, { toUserId: cara, mediaId: picture.id })).rejects.toThrow(/not available/);   // already used
    const seen = (await thread(ben, conversationId))!.messages.at(-1)!;
    expect(seen).toMatchObject({ body: "", photo: { id: picture.id } });
    expect((await conversationsFor(ben)).find((summary) => summary.id === conversationId)!.last?.text).toBe("Sent a photo");
    expect([await mayViewMessagePhoto(ben, picture.id), await mayViewMessagePhoto(ana, picture.id), await mayViewMessagePhoto(cara, picture.id)]).toEqual([true, true, false]);

    // the tidy-up does not take a photo that was sent in a message
    await db.mediaAsset.update({ where: { id: picture.id }, data: { createdAt: new Date(Date.now() - (UNPOSTED_UPLOAD_HOURS + 2) * 3_600_000) } });
    await housekeeping();
    expect(await db.mediaAsset.findUnique({ where: { id: picture.id } })).not.toBeNull();

    const { storageKey } = await db.mediaAsset.findUniqueOrThrow({ where: { id: picture.id } });
    expect(await deleteMessage(ana, messageId)).toBe(true);
    expect(await db.mediaAsset.findUnique({ where: { id: picture.id } })).toBeNull();
    expect(await getStorage().get(storageKey)).toBeNull();
  });

  it("may also be a document, a PDF (since 17 October 2026: the owner asked for files and documents in messages)", async () => {
    const { PDFDocument } = await import("pdf-lib");
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const document = await saveUpload(ana, Buffer.from(await pdf.save()));
    await expect(sendMessage(ana, { toUserId: ben, mediaId: document.id })).resolves.toMatchObject({ messageId: expect.any(String) });
  });
});

describe("reporting a message", () => {
  it("can be done by someone in the conversation, shows the moderators that message, and an upheld report removes its content", async () => {
    const picture = await saveUpload(ben, await photo());
    const { conversationId, messageId } = await sendMessage(ben, { toUserId: ana, body: "Threatening words.", mediaId: picture.id });
    await expect(raiseFlag(cara, { kind: "CREDIBLE_THREAT", messageId, reason: "I am not even in this conversation." })).rejects.toThrow(/no longer there/);
    await expect(raiseFlag(ben, { kind: "SPAM", messageId, reason: "Reporting my own message here." })).rejects.toThrow(/your own message/);
    const flag = await raiseFlag(ana, { kind: "CREDIBLE_THREAT", messageId, reason: "This reads as a threat against me." });
    await expect(raiseFlag(ana, { kind: "CREDIBLE_THREAT", messageId, reason: "This reads as a threat against me." })).rejects.toThrow(/already reported/);

    await resolveFlag({ id: mod, role: "MODERATOR" }, { flagId: flag.id, upheld: true, resolution: "A threat of violence against the recipient." });
    const removed = (await thread(ana, conversationId))!.messages.find((message) => message.id === messageId)!;
    expect(removed).toMatchObject({ removed: true, body: "", photo: null, article: null });
    expect(await db.mediaAsset.findUnique({ where: { id: picture.id } })).toBeNull();
    const record = await db.flag.findUniqueOrThrow({ where: { id: flag.id } });   // the decision is kept (it is not on the public record)
    expect([record.status, record.messageId]).toEqual(["UPHELD", messageId]);
    await expect(raiseFlag(ana, { kind: "SPAM", messageId, reason: "Reporting it again after removal." })).rejects.toThrow(/no longer there/);
  });
});
