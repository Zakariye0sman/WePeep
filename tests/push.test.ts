// Notifications on the phone (lib/notifications/push.ts), against a real (temporary) database, with Web Push itself stood in for:
// nothing leaves this computer. The rules that must hold: a phone is kept only from a real push service, and for its
// own sign-in (signing out takes it away); what the person is told, and a message written to them, go to their
// phones in the app's own words (never the words of a message), with the number of things waiting; a phone that let
// go is forgotten; nothing is queued for someone with no phone, or for a conversation they muted.
import { beforeAll, describe, expect, it, vi } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

const sent: { endpoint: string; payload: Record<string, unknown> }[] = [];
let answer: (endpoint: string) => number = () => 201;
vi.mock("web-push", () => ({
  default: {
    setVapidDetails: () => undefined,
    sendNotification: async (phone: { endpoint: string }, payload: string) => {
      sent.push({ endpoint: phone.endpoint, payload: JSON.parse(payload) as Record<string, unknown> });
      const status = answer(phone.endpoint);
      if (status >= 400) throw Object.assign(new Error("the push service said no"), { statusCode: status });
      return { statusCode: status };
    },
  },
}));

await withTestDatabase();
process.env.VAPID_PUBLIC_KEY = "test-public-key";
process.env.VAPID_PRIVATE_KEY = "test-private-key";
process.env.VAPID_SUBJECT = "mailto:push-test@example.test";
const { db } = await import("@/lib/db");
const { PushError, deliverMessage, deliverNotification, forgetPhone, savePhone, waitingFor } = await import("@/lib/notifications/push");
const { PUSH_MESSAGE_JOB, PUSH_NOTIFICATION_JOB } = await import("@/lib/notifications/push-jobs");
const { notify } = await import("@/lib/notifications");
const { sendMessage, setMuted } = await import("@/lib/messages");
const { toggleFollow } = await import("@/lib/posts/votes");

let made = 0;
const person = async (name: string) => (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}`, displayName: `${name[0].toUpperCase()}${name.slice(1)}` }, select: { id: true } })).id;
const signIn = async (userId: string) => (await db.session.create({ data: { sessionToken: `token-${userId}-${(made += 1)}`, userId, expires: new Date(Date.now() + 86_400_000) }, select: { sessionToken: true } })).sessionToken;
const phone = (endpoint: string) => ({ endpoint, keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } });
const FCM = "https://fcm.googleapis.com/fcm/send/abc";

let ana: string, ben: string;
beforeAll(async () => {
  [ana, ben] = await Promise.all([person("ana"), person("ben")]);
});

describe("a phone", () => {
  it("is kept only from a real push service, over https, and only in the shape a browser gives", async () => {
    const token = await signIn(ana);
    await savePhone(ana, token, phone(FCM));
    expect(await db.pushSubscription.count({ where: { userId: ana } })).toBe(1);
    await savePhone(ana, token, phone("https://web.push.apple.com/QGuQyavXutnMH"));
    await savePhone(ana, token, phone("https://updates.push.services.mozilla.com/wpush/v2/gAAA"));
    expect(await db.pushSubscription.count({ where: { userId: ana } })).toBe(3);
    for (const address of ["https://attacker.example/push", "http://fcm.googleapis.com/fcm/send/x", "https://googleapis.com.attacker.example/x", "not an address"]) {
      await expect(savePhone(ana, token, phone(address)), address).rejects.toBeInstanceOf(PushError);
    }
    await expect(savePhone(ana, token, { endpoint: FCM })).rejects.toBeInstanceOf(PushError);
    await expect(savePhone(ana, token, null)).rejects.toBeInstanceOf(PushError);
  });

  it("belongs to its sign-in: turned off by its owner alone, and gone when that sign-in ends", async () => {
    const token = await signIn(ben);
    await savePhone(ben, token, phone("https://fcm.googleapis.com/fcm/send/ben"));
    await forgetPhone(ana, "https://fcm.googleapis.com/fcm/send/ben");   // (nobody turns off someone else's)
    expect(await db.pushSubscription.count({ where: { userId: ben } })).toBe(1);
    await db.session.delete({ where: { sessionToken: token } });   // (signing out)
    expect(await db.pushSubscription.count({ where: { userId: ben } })).toBe(0);
  });
});

describe("what is sent", () => {
  it("is queued for someone with a phone, and says what the app says, where it leads, and how many things wait", async () => {
    const carl = await person("carl");
    const dora = await person("dora");
    expect(await notify({ userId: carl, kind: "FOLLOW", actorId: dora })).toBe(true);
    expect(await db.job.count({ where: { type: PUSH_NOTIFICATION_JOB } })).toBe(0);   // (no phone: nothing queued)
    await savePhone(carl, await signIn(carl), phone("https://fcm.googleapis.com/fcm/send/carl"));
    await notify({ userId: carl, kind: "MENTION", actorId: dora });
    const job = await db.job.findFirstOrThrow({ where: { type: PUSH_NOTIFICATION_JOB } });
    sent.length = 0;
    expect(await deliverNotification((job.payload as { notificationId: string }).notificationId)).toBe(1);
    expect(sent[0].payload).toMatchObject({ title: "Prosophic", body: "Dora mentioned you", url: "/", badge: await waitingFor(carl) });
    expect(await waitingFor(carl)).toBe(2);
    // seen already, on another screen: nothing to say
    await db.notification.updateMany({ where: { userId: carl }, data: { readAt: new Date() } });
    expect(await deliverNotification((job.payload as { notificationId: string }).notificationId)).toBe(0);
  });

  it("for a message says who wrote, never what; and is not queued for a conversation the person muted", async () => {
    const eve = await person("eve");
    const finn = await person("finn");
    await toggleFollow(finn, { userId: eve });   // (finn follows eve: her message is not a request to him)
    await savePhone(finn, await signIn(finn), phone("https://fcm.googleapis.com/fcm/send/finn"));
    const first = await sendMessage(eve, { toUserId: finn, body: "The bridge is open again." });
    const queued = await db.job.findMany({ where: { type: PUSH_MESSAGE_JOB } });
    expect(queued.map((job) => job.payload)).toEqual([{ userId: finn, senderId: eve, conversationId: first.conversationId, request: false }]);
    sent.length = 0;
    await deliverMessage({ userId: finn, senderId: eve, conversationId: first.conversationId, request: false });
    expect(sent[0].payload).toMatchObject({ body: "Eve sent you a message", url: `/messages/${first.conversationId}`, tag: `conversation-${first.conversationId}` });
    expect(JSON.stringify(sent[0].payload)).not.toContain("bridge");
    await setMuted(finn, first.conversationId, true);
    await sendMessage(eve, { conversationId: first.conversationId, body: "Still open." });
    expect(await db.job.count({ where: { type: PUSH_MESSAGE_JOB } })).toBe(1);   // (the muted conversation: nothing new)
  });

  it("forgets a phone that let go, and keeps one whose push service only failed for a moment", async () => {
    const gil = await person("gil");
    const token = await signIn(gil);
    await savePhone(gil, token, phone("https://fcm.googleapis.com/fcm/send/gone"));
    await savePhone(gil, token, phone("https://fcm.googleapis.com/fcm/send/busy"));
    answer = (endpoint) => (endpoint.endsWith("gone") ? 410 : 503);
    await notify({ userId: gil, kind: "FOLLOW", actorId: ana });
    const note = await db.notification.findFirstOrThrow({ where: { userId: gil } });
    expect(await deliverNotification(note.id)).toBe(0);
    expect((await db.pushSubscription.findMany({ where: { userId: gil } })).map((one) => one.endpoint)).toEqual(["https://fcm.googleapis.com/fcm/send/busy"]);
    answer = () => 201;
  });
});
