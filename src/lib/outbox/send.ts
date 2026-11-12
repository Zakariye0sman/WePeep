// Sending: a post from the editor, and the posts waiting in the outbox. Browser only.
//
// The outbox is sent while WePeep is open (a page of it, or the app): when it is opened, when the connection
// returns, and every so often in between. Nothing sends it while WePeep is closed.
import { UploadError, uploadFile, uploadStatus, uploadedUnder } from "@/components/composer/upload";
import { dueNow, forgettable, retryDelay, titleOf, type OutboxItem } from "@/lib/outbox/logic";
import { allItems, getItem, outboxSupported, putItem, removeItem } from "@/lib/outbox/store";

export type Submitted =
  | { kind: "published"; url: string }
  /** the site will not publish it as it is, and says why */
  | { kind: "refused"; error: string; field?: string }
  | { kind: "signed-out" }
  /** the site was not reached at all */
  | { kind: "offline" }
  /** the site failed: later may work */
  | { kind: "failed" };

/** Publishes a post. Sent again with the same `clientId`, it gives back the post already published. */
export async function submitPost(clientId: string, post: unknown): Promise<Submitted> {
  let response: Response;
  try {
    response = await fetch("/api/posts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clientId, post }) });
  } catch {
    return { kind: "offline" };
  }
  if (response.status === 401) return { kind: "signed-out" };
  const data = (await response.json().catch(() => null)) as { url?: unknown; error?: unknown; field?: unknown } | null;
  if (response.ok && typeof data?.url === "string") return { kind: "published", url: data.url };
  if (response.status >= 400 && response.status < 500 && typeof data?.error === "string") {
    return { kind: "refused", error: data.error, field: typeof data.field === "string" ? data.field : undefined };
  }
  return { kind: "failed" };
}

/** How often a video whose faces the site is blurring is asked after. */
const BLUR_POLL_MS = 5000;
/** A file that may have arrived may still be passing through the site's hands: asked after once more, this much later. */
const ARRIVED_RECHECK_MS = 2500;

/** One waiting post: its files, then the post. "stop": nothing more can be sent just now (no connection, or signed out). */
async function sendItem(item: OutboxItem): Promise<"done" | "stop"> {
  const later = async (delay: number, counted = true) => {
    if (counted) item.attempts += 1;
    item.nextTryAt = Date.now() + delay;
    await putItem(item);
  };
  const needsYou = async (problem: string) => {
    item.state = "needs-you";
    item.problem = problem;
    await putItem(item);
  };

  for (const file of item.files) {
    if (file.uploadedId) continue;
    try {
      // A try that was cut short on this side (the app was closed, or the page loaded again, while the file was going
      // up; or the answer never came back) has often reached the site all the same. So before a file is sent a second
      // time the site is asked whether it has it, and once more a moment later: a clip is too large to send twice
      // for nothing.
      let saved = file.tried ? await uploadedUnder(file.key) : null;
      if (!saved && file.tried) {
        await new Promise((resolve) => setTimeout(resolve, ARRIVED_RECHECK_MS));
        saved = await uploadedUnder(file.key);
      }
      if (!saved) {
        if (!file.tried) {
          file.tried = true;
          await putItem(item);   // (kept before the file goes: whatever happens next, this try is known to have begun)
        }
        saved = await uploadFile(file.blob, { name: file.name, faceBlurApplied: file.blurred && !file.blurAreas?.length, blurAreas: file.blurAreas, key: file.key, edits: file.edits, videoEdits: file.videoEdits, altText: file.altText, words: file.words, takes: file.takes });
      }
      file.uploadedId = saved.id;
      file.ready = saved.status === "READY";
      await putItem(item);   // (kept at once: if the next step fails, this file is not sent a second time)
    } catch (error) {
      const kind = error instanceof UploadError ? error.kind : "server";
      if (kind === "signed-out") return "stop";
      if (kind === "refused") {
        await needsYou(`${file.name}: ${(error as Error).message}`);
        return "done";
      }
      await later(retryDelay(item.attempts));
      return kind === "network" ? "stop" : "done";
    }
  }

  // a video whose faces the site is blurring cannot be published until that is done
  for (const file of item.files) {
    if (file.ready || !file.uploadedId) continue;
    const status = await uploadStatus(file.uploadedId);
    if (status === "READY") {
      file.ready = true;
    } else if (status === "PROCESSING") {
      await later(BLUR_POLL_MS, false);
      return "done";
    } else if (status === "FAILED") {
      file.uploadedId = undefined;
      await needsYou("Faces could not be blurred in a video, so the site deleted its copy and nothing was published. You can try again, or open the report and choose a different video.");
      return "done";
    } else if (status === "GONE") {
      file.uploadedId = undefined;   // (the site no longer has it: sent again on the next try)
      await later(0, false);
      return "done";
    } else {
      await later(retryDelay(item.attempts));
      return "stop";
    }
  }

  const post = item.post!;
  // (which of its files the app's camera recorded, by their ids on the site: every other file was chosen from the phone)
  const capture = Object.fromEntries(item.files.filter((file) => file.capture?.inApp).map((file) => [file.uploadedId as string, file.capture!]));
  const outcome = await submitPost(item.id, { ...post, mediaIds: [...post.mediaIds, ...item.files.map((file) => file.uploadedId as string)], ...(Object.keys(capture).length ? { capture } : {}) });
  if (outcome.kind === "published") {
    // What stays is one line saying it was published. The files and the words are no longer kept on the device.
    await putItem({ ...item, state: "sent", files: [], post: null, draft: null, title: titleOf(item), postUrl: outcome.url, sentAt: Date.now(), problem: null });
    return "done";
  }
  if (outcome.kind === "refused") {
    await needsYou(outcome.error);
    return "done";
  }
  if (outcome.kind === "signed-out") return "stop";
  await later(retryDelay(item.attempts));
  return outcome.kind === "offline" ? "stop" : "done";
}

let running = false;

/**
 * Sends what this person has waiting, oldest first. Safe to call at any time and from every open tab: only one runs
 * at once, and a post that is sent twice all the same is published once.
 */
/** The post being sent just now (its row says "Sending"), told as it changes. */
let sendingId: string | null = null;
export const SENDING_CHANGED = "wepeop:outbox-sending";
export const sendingNow = (): string | null => sendingId;
function markSending(id: string | null) {
  sendingId = id;
  window.dispatchEvent(new Event(SENDING_CHANGED));
}

export async function runOutbox(viewerId: string): Promise<void> {
  if (running || !outboxSupported() || navigator.onLine === false) return;
  running = true;
  try {
    const work = async () => {
      const items = await allItems();
      for (const old of forgettable(items, Date.now())) await removeItem(old.id);
      for (const due of dueNow(items, viewerId, Date.now())) {
        const item = await getItem(due.id);   // (as it is now: it may have been deleted or opened in the editor meanwhile)
        if (!item || item.kind !== "post" || item.state !== "waiting" || !item.post) continue;
        markSending(item.id);
        const outcome = await sendItem(item).finally(() => markSending(null));
        if (outcome === "stop") break;
      }
    };
    if (navigator.locks?.request) {
      await navigator.locks.request("wepeop-outbox", { ifAvailable: true }, async (lock) => {
        if (lock) await work();
      });
    } else {
      await work();
    }
  } catch (error) {
    console.error("[outbox] sending stopped", error);
  } finally {
    running = false;
  }
}
