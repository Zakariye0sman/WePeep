// Where the outbox is kept: IndexedDB, the browser's own database, which holds files as well as text and survives
// the app being closed. Browser only. (What an item is, and why: logic.ts.)
import { OUTBOX_DB, OUTBOX_STORE, OUTBOX_VERSION, type OutboxItem } from "@/lib/outbox/logic";

/** Told when the outbox changes, in this tab or another: lists redraw. */
export const OUTBOX_CHANGED = "prosophic:outbox-changed";
/** Asks whichever page is open to try sending now. */
export const OUTBOX_KICK = "prosophic:outbox-kick";

const CHANNEL = "prosophic-outbox";

export const outboxSupported = (): boolean => typeof indexedDB !== "undefined";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(OUTBOX_DB, OUTBOX_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(OUTBOX_STORE)) request.result.createObjectStore(OUTBOX_STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("The device's storage could not be opened."));
    request.onblocked = () => reject(new Error("The device's storage is busy."));
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(OUTBOX_STORE, mode);
      const request = work(transaction.objectStore(OUTBOX_STORE));
      // (a write counts once the whole transaction has: that is when it is really on the device)
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error ?? request.error ?? new Error("The device's storage refused that."));
      transaction.onabort = () => reject(transaction.error ?? new Error("The device has no room left for that."));
    });
  } finally {
    database.close();
  }
}

function announce() {
  window.dispatchEvent(new Event(OUTBOX_CHANGED));
  try {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage("changed");
    channel.close();
  } catch {
    /* a browser with no way to tell its other tabs: they see the change when they next look */
  }
}

/** Everything on the device, oldest first. Empty where there is no such storage (nothing can have been kept). */
export async function allItems(): Promise<OutboxItem[]> {
  if (!outboxSupported()) return [];
  const items = await run<OutboxItem[]>("readonly", (store) => store.getAll());
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function getItem(id: string): Promise<OutboxItem | null> {
  if (!outboxSupported()) return null;
  return (await run<OutboxItem | undefined>("readonly", (store) => store.get(id))) ?? null;
}

/** Keeps an item (in place of any with the same id). Throws when the device will not take it: no room, usually. */
export async function putItem(item: OutboxItem): Promise<void> {
  await run("readwrite", (store) => store.put(item));
  announce();
}

export async function removeItem(id: string): Promise<void> {
  if (!outboxSupported()) return;
  await run("readwrite", (store) => store.delete(id));
  announce();
}

/** Asks the browser not to clear this site's storage when the device runs short. It may say no; nothing depends on it. */
export function askToKeep(): void {
  try {
    void navigator.storage?.persist?.().catch(() => undefined);
  } catch {
    /* not offered here */
  }
}

/** Calls back whenever the outbox changes, here or in another tab. Returns how to stop. */
export function onOutboxChange(listener: () => void): () => void {
  window.addEventListener(OUTBOX_CHANGED, listener);
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = listener;
  } catch {
    channel = null;
  }
  return () => {
    window.removeEventListener(OUTBOX_CHANGED, listener);
    channel?.close();
  };
}

export const kickOutbox = (): void => {
  window.dispatchEvent(new Event(OUTBOX_KICK));
};
