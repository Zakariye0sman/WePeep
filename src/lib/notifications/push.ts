// Notifications on the phone (the owner, 15 October 2026: "Phone notifications, plus the red unread count on the app
// icon"). What a person is told (lib/notifications/index.ts), and a message written to them (lib/messages/index.ts), also appear on
// each phone where they turned this on (Settings, "Notifications on this phone"), with the app closed, and the number
// of things waiting for them goes on the app's icon where the phone shows one.
//
// It goes through the push service of the phone's own browser (Google's, Apple's, Mozilla's or Microsoft's), sealed by
// the Web Push standard so that only that phone can open it: the push service carries it and cannot read it. The site
// signs what it sends with its own keys (VAPID, in its settings; never shown). A notification says who and what kind
// ("Ana replied to your post", "@ben sent you a message"): never the words of a message, which stay in the app.
import webpush from "web-push";
import { z } from "zod";

import { db } from "@/lib/db";
import { inQuietHours } from "@/lib/notifications/quiet";
import { unreadCount } from "@/lib/messages";
import { phoneWords, unreadNotificationCount } from "@/lib/notifications";
import { pushReady } from "@/lib/notifications/push-jobs";

/** A sentence the person can act on. */
export class PushError extends Error {}

/** The key a phone's browser asks the push service for an address with. Public by design: it is half of a pair. */
export function pushPublicKey(): string | null {
  return pushReady() ? process.env.VAPID_PUBLIC_KEY! : null;
}

/**
 * The push services a phone's browser gets its address from. Nothing is ever sent anywhere else, so that nobody can
 * hand the site an address of their choosing to make it send something there.
 */
const PUSH_SERVICES = [/(^|\.)googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];

const phoneShape = z.object({
  endpoint: z.string().max(2000),
  keys: z.object({ p256dh: z.string().min(16).max(200), auth: z.string().min(8).max(100) }),
});

/** Keeps a phone where the person signed in on it wants their notifications (it replaces what that address had). */
export async function savePhone(userId: string, sessionToken: string, raw: unknown): Promise<void> {
  const parsed = phoneShape.safeParse(raw);
  if (!parsed.success) throw new PushError("This phone could not be set up for notifications. Please try again.");
  let address: URL;
  try {
    address = new URL(parsed.data.endpoint);
  } catch {
    throw new PushError("This phone could not be set up for notifications. Please try again.");
  }
  if (address.protocol !== "https:" || !PUSH_SERVICES.some((service) => service.test(address.hostname))) {
    throw new PushError("This browser's notification service is not one Prosophic sends to.");
  }
  const { endpoint, keys } = parsed.data;
  await db.pushSubscription.upsert({
    where: { endpoint },
    create: { userId, sessionToken, endpoint, p256dh: keys.p256dh, auth: keys.auth },
    update: { userId, sessionToken, p256dh: keys.p256dh, auth: keys.auth },
  });
}

/** Lets a phone go: the person turned its notifications off (only their own phone, by its address). */
export async function forgetPhone(userId: string, endpoint: string): Promise<void> {
  await db.pushSubscription.deleteMany({ where: { userId, endpoint } });
}

/** How many things wait for the person: notifications not yet seen, and unread messages (the number on the icon). */
export async function waitingFor(userId: string): Promise<number> {
  const [notices, messages] = await Promise.all([unreadNotificationCount(userId), unreadCount(userId)]);
  return notices + messages;
}

/** What a phone is sent: the words, where a tap on it leads, and a tag (a newer one with the same tag replaces it). */
export type PhoneNote = { body: string; url: string; tag: string };

let keysSet = false;

/**
 * Sends to every phone the person turned this on for. Returns on how many it arrived. Not in their quiet hours
 * (lib/notifications/quiet.ts), unless it is `urgent` (an emergency contact's alert). Never to a teen's account, which
 * has its notifications in the app alone (lib/accounts/teens.ts), unless it is `urgent` too.
 */
export async function deliver(userId: string, note: PhoneNote, { urgent = false } = {}): Promise<number> {
  if (!pushReady()) return 0;
  if (!urgent) {
    const hours = await db.user.findUnique({ where: { id: userId }, select: { quietFrom: true, quietTo: true, quietZone: true, teen: true } });
    if (hours?.teen || (hours && inQuietHours(hours))) return 0;
  }
  const phones = await db.pushSubscription.findMany({ where: { userId }, select: { id: true, endpoint: true, p256dh: true, auth: true } });
  if (phones.length === 0) return 0;
  if (!keysSet) {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
    keysSet = true;
  }
  const payload = JSON.stringify({ title: "Prosophic", body: note.body, url: note.url, tag: note.tag, badge: await waitingFor(userId) });
  let arrived = 0;
  for (const phone of phones) {
    try {
      await webpush.sendNotification({ endpoint: phone.endpoint, keys: { p256dh: phone.p256dh, auth: phone.auth } }, payload, { TTL: 24 * 60 * 60, urgency: "normal", timeout: 10_000 });
      arrived += 1;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      // the phone let go of it (the app removed, the permission taken back): it is forgotten here too
      if (status === 404 || status === 410) await db.pushSubscription.delete({ where: { id: phone.id } }).catch(() => undefined);
      else console.error("a notification could not be sent to a phone", status ?? (error as Error).message);
    }
  }
  return arrived;
}

/** A notification (a Notification row) sent on to the person's phones, in the same words the app shows (folded the
 *  same way: "Ana and 3 others liked your post"). */
export async function deliverNotification(notificationId: string): Promise<number> {
  const words = await phoneWords(notificationId);
  if (!words) return 0;   // (seen already, on another screen: nothing to say)
  // (someone's panic button: through quiet hours too)
  const kind = (await db.notification.findUnique({ where: { id: notificationId }, select: { kind: true } }))?.kind;
  const urgent = kind === "PANIC" || kind === "CHECK_IN_MISSED";
  return deliver(words.userId, { body: words.body, url: words.url, tag: words.tag }, { urgent });
}

/** A message written to someone, sent on to their phones: who wrote, never what. */
export async function deliverMessage(payload: { userId: string; senderId: string; conversationId: string; request: boolean }): Promise<number> {
  const sender = await db.user.findUnique({ where: { id: payload.senderId }, select: { username: true, displayName: true } });
  if (!sender) return 0;
  const who = sender.displayName || (sender.username ? `@${sender.username}` : "Someone");
  return deliver(payload.userId, {
    body: payload.request ? `${who} sent you a message request` : `${who} sent you a message`,
    url: `/messages/${payload.conversationId}`,
    tag: `conversation-${payload.conversationId}`,   // (a newer message in the same conversation replaces the one before)
  });
}
