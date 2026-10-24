// Forwarding, documents, places and polls in messages (lib/messages/index.ts, 17 October 2026), against a real (temporary)
// database. What must hold: a PDF can go with a message; a place is kept to about a metre and shown to the
// conversation, with its name; a poll is asked in a group only, with its question and different answers, one answer
// each (changed, or taken back), seen by the group with who chose what, and never answered from outside it; a forwarded
// message says so, keeps its words, and carries its own copy of a file; forwarding is refused for a poll, a message set
// to disappear, one in a request not accepted, and one removed; a moderator's removal takes a message's place and poll
// with it. The people and files are fictional.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-forward-storage-"));
delete process.env.C2PA_SIGN_CERT;
delete process.env.C2PA_SIGN_KEY;
const { db } = await import("@/lib/db");
const { answerChatPoll, editMessage, forwardMessage, sendMessage, setDisappearing, startGroup, thread } = await import("@/lib/messages");
const { saveUpload } = await import("@/lib/media/upload");
const { REMOVAL_REASONS, raiseFlag, resolveFlag } = await import("@/lib/moderation");
const { resetLimits } = await import("@/lib/moderation/limits");

let made = 0;
const person = async (name: string, role: "USER" | "MODERATOR" = "USER") => (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}`, role }, select: { id: true } })).id;
/** Each follows the others, so what they send each other goes to the inbox, not to the requests. */
const friends = async (...ids: string[]) => {
  for (const one of ids) for (const other of ids) if (one !== other) await db.follow.create({ data: { followerId: one, userId: other } });
};
const shown = async (viewerId: string, conversationId: string, messageId: string) => (await thread(viewerId, conversationId))!.messages.find((one) => one.id === messageId)!;
const removeAfterReport = async (reporterId: string, messageId: string, moderator: { id: string; role: "MODERATOR" }) => {
  const flag = await raiseFlag(reporterId, { kind: REMOVAL_REASONS[0], messageId, reason: "This message breaks the rules of the site." });
  await resolveFlag(moderator, { flagId: flag.id, upheld: true, resolution: "It broke the rules, so it was removed." });
};

let ana = "";
let ben = "";
let cara = "";
let dan = "";
let moderator: { id: string; role: "MODERATOR" };
beforeAll(async () => {
  resetLimits();
  ana = await person("ana");
  ben = await person("ben");
  cara = await person("cara");
  dan = await person("dan");
  moderator = { id: await person("mod", "MODERATOR"), role: "MODERATOR" };
  await friends(ana, ben, cara);
});

describe("a message", () => {
  it("can carry a PDF", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const document = await saveUpload(ana, Buffer.from(await pdf.save()));
    const sent = await sendMessage(ana, { toUserId: ben, body: "The council's notice.", mediaId: document.id });
    expect((await shown(ben, sent.conversationId, sent.messageId)).document).toEqual({ id: document.id });
  });

  it("can share a place, kept to about a metre, with its name", async () => {
    const sent = await sendMessage(ana, { toUserId: ben, body: "", location: { latitude: 44.9778123456, longitude: -93.2650987654, label: "Nicollet Mall" } });
    expect((await shown(ben, sent.conversationId, sent.messageId)).location).toEqual({ latitude: 44.97781, longitude: -93.2651, label: "Nicollet Mall" });
  });
});

describe("a poll", () => {
  it("is asked in a group only, with its question and different answers", async () => {
    await expect(sendMessage(ana, { toUserId: ben, body: "Which day?", poll: { options: ["Monday", "Tuesday"] } })).rejects.toThrow(/in a group/);
    await expect(startGroup(ana, { userIds: [ben, cara], body: "Which day?", poll: { options: ["Monday", "monday"] } })).rejects.toThrow(/different/);
    await expect(startGroup(ana, { userIds: [ben, cara], body: "Which day?", poll: { options: ["Monday"] } })).rejects.toThrow(/two answers/);
  });

  it("takes one answer each, changed or taken back, seen by the group, never from outside it", async () => {
    const group = await startGroup(ana, { userIds: [ben, cara], body: "Which day for the clean-up?", poll: { options: ["Saturday", "Sunday", "Either"] } });
    const options = (await shown(ana, group.conversationId, group.messageId)).poll!.options;
    expect(options.map((one) => one.text)).toEqual(["Saturday", "Sunday", "Either"]);
    expect(await answerChatPoll(ben, group.messageId, options[0].id)).toBe(options[0].id);
    expect(await answerChatPoll(cara, group.messageId, options[0].id)).toBe(options[0].id);
    expect(await answerChatPoll(ben, group.messageId, options[1].id)).toBe(options[1].id);   // (changed)
    expect(await answerChatPoll(cara, group.messageId, options[0].id)).toBeNull();   // (taken back)
    await expect(answerChatPoll(dan, group.messageId, options[0].id)).rejects.toThrow(/not in a conversation of yours/);
    const poll = (await shown(ana, group.conversationId, group.messageId)).poll!;
    expect(poll.total).toBe(1);
    expect(poll.options[0]).toMatchObject({ count: 0, who: [] });
    expect(poll.options[1]).toMatchObject({ count: 1, mine: false, who: [expect.stringContaining("ben")] });
    expect((await shown(ben, group.conversationId, group.messageId)).poll!.options[1]).toMatchObject({ mine: true, who: ["You"] });
    // (its question stays as people answered it)
    expect((await shown(ana, group.conversationId, group.messageId)).editable).toBe(false);
    await expect(editMessage(ana, group.messageId, "Which day for the party?")).rejects.toThrow(/cannot be changed/);
  });
});

describe("forwarding", () => {
  it("says so, keeps the words, and carries its own copy of a file", async () => {
    const picture = await saveUpload(ana, await sharp({ create: { width: 40, height: 30, channels: 3, background: "#468" } }).jpeg().toBuffer());
    const sent = await sendMessage(ana, { toUserId: ben, body: "The bridge this morning.", mediaId: picture.id });
    const passed = await forwardMessage(ben, sent.messageId, { toUserId: cara });
    const copy = await db.message.findUniqueOrThrow({ where: { id: passed.messageId }, select: { forwarded: true, body: true, senderId: true, mediaId: true, media: { select: { sha256: true, uploaderId: true } } } });
    const original = await db.mediaAsset.findUniqueOrThrow({ where: { id: picture.id }, select: { sha256: true } });
    expect(copy).toMatchObject({ forwarded: true, body: "The bridge this morning.", senderId: ben });
    expect(copy.mediaId).not.toBe(picture.id);
    expect(copy.media).toEqual({ sha256: original.sha256, uploaderId: ben });
    expect((await shown(cara, passed.conversationId, passed.messageId)).forwarded).toBe(true);
  });

  it("is refused for a poll, a message set to disappear, one in a request not accepted, and one removed", async () => {
    const group = await startGroup(ana, { userIds: [ben, cara], body: "Bring what?", poll: { options: ["Bags", "Gloves"] } });
    await expect(forwardMessage(ben, group.messageId, { toUserId: cara })).rejects.toThrow(/poll/);

    const before = await sendMessage(ana, { toUserId: cara, body: "Sent before it was turned on." });
    await setDisappearing(ana, before.conversationId, 24);
    const fleeting = await sendMessage(ana, { conversationId: before.conversationId, body: "This one will go." });
    await expect(forwardMessage(cara, fleeting.messageId, { toUserId: ben })).rejects.toThrow(/disappear/);
    await expect(forwardMessage(cara, before.messageId, { toUserId: ben })).resolves.toMatchObject({ messageId: expect.any(String) });

    const request = await sendMessage(dan, { toUserId: ana, body: "Hello from someone you do not follow." });
    await expect(forwardMessage(ana, request.messageId, { toUserId: ben })).rejects.toThrow(/not there to forward/);

    const placed = await sendMessage(ben, { toUserId: ana, body: "Meet here.", location: { latitude: 51.5, longitude: -0.12 } });
    await removeAfterReport(ana, placed.messageId, moderator);
    await expect(forwardMessage(ana, placed.messageId, { toUserId: cara })).rejects.toThrow(/removed/);
  });

  it("leaves nothing of a removed message's place or poll", async () => {
    const placed = await sendMessage(cara, { toUserId: ana, body: "Here.", location: { latitude: 48.85, longitude: 2.35, label: "A square" } });
    await removeAfterReport(ana, placed.messageId, moderator);
    expect(await db.message.findUniqueOrThrow({ where: { id: placed.messageId }, select: { latitude: true, longitude: true, placeLabel: true } })).toEqual({ latitude: null, longitude: null, placeLabel: null });
    const group = await startGroup(ana, { userIds: [ben, cara], body: "Which park?", poll: { options: ["North", "South"] } });
    await removeAfterReport(ben, group.messageId, moderator);
    expect(await db.chatPollOption.count({ where: { messageId: group.messageId } })).toBe(0);
  });
});
