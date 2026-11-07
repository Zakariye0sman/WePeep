// Reactions, changing a sent message, disappearing messages and "typing…" (the owner's list, 15 October 2026), against
// a real (temporary) database. The rules that must hold: one reaction each, taken back or changed by choosing again,
// never in a request; a message changed only by its sender, within a quarter of an hour, never once reported; messages
// sent since disappearing was turned on go when their time is up, except one reported and not decided on; typing is
// told only between people who accepted the conversation and both show when they are active. The people are fictional.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-message-extras-storage-"));
const { db } = await import("@/lib/db");
const { MessageError, editMessage, reactToMessage, sendMessage, setDisappearing, signalTyping, sweepDisappearedMessages, thread } = await import("@/lib/messages");
const { toggleFollow } = await import("@/lib/posts/votes");
const { raiseFlag, REMOVAL_REASONS } = await import("@/lib/moderation");
const { listen, resetLive } = await import("@/lib/notifications/live");

let made = 0;
const person = async (name: string) => (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}` }, select: { id: true } })).id;
/** A conversation between two people who follow each other (no request), with a first message from the first. */
async function talking(body = "Hello.") {
  const [one, two] = await Promise.all([person("one"), person("two")]);
  await toggleFollow(one, { userId: two });
  await toggleFollow(two, { userId: one });
  const sent = await sendMessage(one, { toUserId: two, body });
  return { one, two, conversationId: sent.conversationId, messageId: sent.messageId };
}
const first = async (viewer: string, conversationId: string) => (await thread(viewer, conversationId))!.messages[0];

describe("reactions", () => {
  it("are one each: the same again takes it back, another changes it; counts shown, the viewer's own marked", async () => {
    const { one, two, conversationId, messageId } = await talking("The bridge is open.");
    expect(await reactToMessage(two, messageId, "❤️")).toBe("❤️");
    expect((await first(one, conversationId)).reactions).toEqual([{ emoji: "❤️", count: 1, mine: false }]);
    expect((await first(two, conversationId)).reactions).toEqual([{ emoji: "❤️", count: 1, mine: true }]);
    expect(await reactToMessage(two, messageId, "👏")).toBe("👏");
    expect((await first(one, conversationId)).reactions).toEqual([{ emoji: "👏", count: 1, mine: false }]);
    expect(await reactToMessage(two, messageId, "👏")).toBeNull();
    expect((await first(one, conversationId)).reactions).toEqual([]);
    await expect(reactToMessage(two, messageId, "🦄")).rejects.toBeInstanceOf(MessageError);
    await expect(reactToMessage(await person("stranger"), messageId, "👍")).rejects.toBeInstanceOf(MessageError);
  });

  it("are not given in a request not yet accepted", async () => {
    const [writer, reader] = await Promise.all([person("writer"), person("reader")]);
    const sent = await sendMessage(writer, { toUserId: reader, body: "Can I ask about the flood?" });
    await expect(reactToMessage(reader, sent.messageId, "👍")).rejects.toThrow("Accept the request first.");
  });
});

describe("changing a sent message", () => {
  it("is its sender's, within a quarter of an hour, and says it was edited", async () => {
    const { one, two, conversationId, messageId } = await talking("The meeting is at 6.");
    expect((await first(one, conversationId)).editable).toBe(true);
    expect((await first(two, conversationId)).editable).toBe(false);
    await editMessage(one, messageId, "The meeting is at 7.");
    const changed = await first(two, conversationId);
    expect(changed.body).toBe("The meeting is at 7.");
    expect(changed.editedAt).not.toBeNull();
    await expect(editMessage(two, messageId, "Not mine to change.")).rejects.toBeInstanceOf(MessageError);
    await expect(editMessage(one, messageId, "   ")).rejects.toBeInstanceOf(MessageError);
    await db.message.update({ where: { id: messageId }, data: { createdAt: new Date(Date.now() - 16 * 60_000) } });
    await expect(editMessage(one, messageId, "Too late.")).rejects.toThrow(/15 minutes/);
    expect((await first(one, conversationId)).editable).toBe(false);
  });

  it("is not possible once the message was reported", async () => {
    const { one, two, messageId } = await talking("Something rude.");
    await raiseFlag(two, { kind: REMOVAL_REASONS[0], messageId, reason: "This message breaks the rules." });
    await expect(editMessage(one, messageId, "Something nice.")).rejects.toThrow(/reported/);
  });
});

describe("disappearing messages", () => {
  it("delete what was sent since they were turned on, once its time is up; earlier messages and reported ones stay", async () => {
    const { one, two, conversationId, messageId: before } = await talking("Said before it was turned on.");
    await db.message.update({ where: { id: before }, data: { createdAt: new Date(Date.now() - 3 * 86_400_000) } });
    await setDisappearing(two, conversationId, 24);
    expect((await thread(one, conversationId))!.disappearing).toMatchObject({ hours: 24 });
    expect((await thread(two, conversationId))!.disappearing).toMatchObject({ by: "you" });
    const due = await sendMessage(one, { conversationId, body: "This goes." });
    const fresh = await sendMessage(two, { conversationId, body: "This stays a while." });
    const reported = await sendMessage(one, { conversationId, body: "This was reported." });
    await raiseFlag(two, { kind: REMOVAL_REASONS[0], messageId: reported.messageId, reason: "This message breaks the rules." });
    const later = new Date(Date.now() + 25 * 3_600_000);
    await db.message.update({ where: { id: fresh.messageId }, data: { createdAt: new Date(Date.now() + 2 * 3_600_000) } });
    expect(await sweepDisappearedMessages(later)).toBe(1);
    const left = (await db.message.findMany({ where: { conversationId }, select: { id: true } })).map((row) => row.id).sort();
    expect(left).toEqual([before, fresh.messageId, reported.messageId].sort());
    expect(left).not.toContain(due.messageId);
    await expect(setDisappearing(one, conversationId, 5)).rejects.toBeInstanceOf(MessageError);
    await expect(setDisappearing(await person("outsider"), conversationId, 24)).rejects.toBeInstanceOf(MessageError);
    await setDisappearing(one, conversationId, null);
    expect((await thread(one, conversationId))!.disappearing).toBeNull();
  });
});

describe("typing", () => {
  it("is told only between people who accepted the conversation and both show when they are active", async () => {
    resetLive();
    const { one, two, conversationId } = await talking("Are you there?");
    const heard: string[] = [];
    const stop = listen(two, (event) => heard.push(`${event.what}:${event.userId}`))!;
    await signalTyping(one, conversationId);
    expect(heard).toEqual([`typing:${one}`]);
    await db.user.update({ where: { id: one }, data: { showActive: false } });
    await signalTyping(one, conversationId);
    expect(heard).toHaveLength(1);
    await db.user.update({ where: { id: one }, data: { showActive: true } });
    await db.user.update({ where: { id: two }, data: { showActive: false } });
    await signalTyping(one, conversationId);
    expect(heard).toHaveLength(1);
    stop();
    // a request not yet accepted: its reader is not told
    const [writer, reader] = await Promise.all([person("asker"), person("asked")]);
    const sent = await sendMessage(writer, { toUserId: reader, body: "Hello?" });
    const quiet: string[] = [];
    const stopQuiet = listen(reader, (event) => quiet.push(event.what))!;
    await signalTyping(writer, sent.conversationId);
    expect(quiet).toEqual([]);
    stopQuiet();
  });
});

describe("marking a conversation unread", () => {
  it("makes its latest message from the other person new again, until it is read", async () => {
    const { markUnread, unreadCount } = await import("@/lib/messages");
    const { one, two, conversationId } = await talking("Are you at the bridge?");
    await thread(two, conversationId);   // (read: opened)
    expect(await unreadCount(two)).toBe(0);
    await markUnread(two, conversationId);
    expect(await unreadCount(two)).toBe(1);
    await markUnread(one, conversationId);   // (nothing from the other person yet: nothing changes)
    expect(await unreadCount(one)).toBe(0);
  });
});
