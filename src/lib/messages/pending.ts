// Messages written with no connection (the owner, 7 November 2026: a clock on anything waiting to send, a tick once it
// is sent): kept on this phone, in the order written, and shown at the foot of their conversation with a clock
// (components/messages/pending-messages.tsx) until they are sent, in that order, when there is a connection (the outbox's
// runner: components/composer/outbox.tsx). Words alone: a photo, a voice message, a place or a poll needs the
// connection there and then. Kept in the browser's storage (PENDING_MESSAGES_KEY), with the person's id. Browser only.
import { sendMessageAction } from "@/app/actions";
import { PENDING_MESSAGES_KEY } from "@/lib/site";

export type PendingMessage = { id: string; owner: string; conversationId: string; body: string; replyToId?: string; writtenAt: string; state: "waiting" | "sending" | "failed"; problem?: string };

export const PENDING_CHANGED = "wepeop:pending-messages";

export function pendingMessages(): PendingMessage[] {
  try {
    return JSON.parse(localStorage.getItem(PENDING_MESSAGES_KEY) ?? "[]") as PendingMessage[];
  } catch {
    return [];
  }
}

function keep(messages: PendingMessage[]) {
  try {
    if (messages.length) localStorage.setItem(PENDING_MESSAGES_KEY, JSON.stringify(messages));
    else localStorage.removeItem(PENDING_MESSAGES_KEY);
  } catch {
    /* storage refused */
  }
  window.dispatchEvent(new Event(PENDING_CHANGED));
}

/** Keeps a message to send when there is a connection. */
export function keepMessage(message: Omit<PendingMessage, "id" | "state" | "writtenAt">): void {
  const id = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  keep([...pendingMessages(), { ...message, id, state: "waiting", writtenAt: new Date().toISOString() }]);
}

export function onPendingChange(changed: () => void): () => void {
  const fromStorage = (event: StorageEvent) => event.key === PENDING_MESSAGES_KEY && changed();
  window.addEventListener(PENDING_CHANGED, changed);
  window.addEventListener("storage", fromStorage);
  return () => {
    window.removeEventListener(PENDING_CHANGED, changed);
    window.removeEventListener("storage", fromStorage);
  };
}

let sending = false;

/**
 * Sends this person's waiting messages, oldest first. What the site would not take is marked failed, with why ("Tap to
 * retry"); with no connection, the rest wait. Whether any was sent (so the conversation is drawn again).
 */
export async function sendPendingMessages(owner: string): Promise<boolean> {
  if (sending || navigator.onLine === false) return false;
  sending = true;
  let any = false;
  try {
    for (const message of pendingMessages().filter((one) => one.owner === owner && one.state === "waiting")) {
      keep(pendingMessages().map((one) => (one.id === message.id ? { ...one, state: "sending" as const } : one)));
      const form = new FormData();
      form.set("conversationId", message.conversationId);
      form.set("body", message.body);
      if (message.replyToId) form.set("replyToId", message.replyToId);
      let result: { error?: string } | undefined;
      try {
        result = await sendMessageAction({}, form);
      } catch {
        // (no connection after all: it waits again, and so does the rest)
        keep(pendingMessages().map((one) => (one.id === message.id ? { ...one, state: "waiting" as const } : one)));
        break;
      }
      if (result?.error) keep(pendingMessages().map((one) => (one.id === message.id ? { ...one, state: "failed" as const, problem: result.error } : one)));
      else {
        keep(pendingMessages().filter((one) => one.id !== message.id));
        any = true;
      }
    }
  } finally {
    sending = false;
  }
  return any;
}

/** A failed message tried again ("Tap to retry"). */
export function retryMessage(id: string): void {
  keep(pendingMessages().map((one) => (one.id === id ? { ...one, state: "waiting" as const, problem: undefined } : one)));
}

/** A failed message let go. */
export function dropMessage(id: string): void {
  keep(pendingMessages().filter((one) => one.id !== id));
}
