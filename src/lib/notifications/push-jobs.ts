// The jobs that send notifications to phones (lib/notifications/push.ts does the sending), and whether this site can send any: a file
// of its own with nothing in it but names, so that what makes the jobs (lib/notifications/index.ts, lib/messages/index.ts) and
// what does them need not know of each other.

/** Something a person was told (a Notification row): `{ notificationId }`. */
export const PUSH_NOTIFICATION_JOB = "push:notification";
/** A message written to someone: `{ userId, senderId, conversationId, request }`. */
export const PUSH_MESSAGE_JOB = "push:message";

/** Whether this site can send notifications to phones: its keys (VAPID) are in its settings. */
export function pushReady(): boolean {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
}
