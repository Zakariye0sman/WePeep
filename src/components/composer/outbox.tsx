"use client";

// The outbox on screen (lib/outbox): reports written with no connection, kept on this device until they are sent.
//   - OutboxRunner, in every page: sends what is waiting, and says in a line under the top bar what is on the device.
//   - OutboxList, on /outbox: each item, with what can be done about it.
//   - OutboxReceipt, in the editor: what is shown once a report has been kept on the device instead of published.
import { useT } from "@/components/shell/language";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { countsFor, editHref, mine, noticeFor, OUTBOX_OWNER_KEY, titleOf, type OutboxItem } from "@/lib/outbox/logic";
import { runOutbox, SENDING_CHANGED, sendingNow } from "@/lib/outbox/send";
import { sendTaps } from "@/lib/outbox/taps";
import { sendPendingMessages } from "@/lib/messages/pending";
import { StatusIcon, type Status } from "@/components/shell/status-icon";
import { allItems, getItem, kickOutbox, onOutboxChange, OUTBOX_KICK, putItem, removeItem } from "@/lib/outbox/store";

/** What is on the device, kept up to date. Null until it has been read. */
export function useOutbox(): OutboxItem[] | null {
  const [items, setItems] = useState<OutboxItem[] | null>(null);
  useEffect(() => {
    let live = true;
    const read = () =>
      allItems().then(
        (found) => live && setItems(found),
        () => live && setItems([]),   // (storage that cannot be opened holds nothing that can be shown)
      );
    void read();
    const stop = onOutboxChange(read);
    return () => {
      live = false;
      stop();
    };
  }, []);
  return items;
}

const watchConnection = (listener: () => void) => {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
};
/** Whether the device says it has a connection. (When it says no, there is none; when it says yes, there may be.) */
export const useOnline = (): boolean => useSyncExternalStore(watchConnection, () => navigator.onLine !== false, () => true);

/**
 * In the editor, in place of the form, once a report has been kept on this device: what will happen to it, and what
 * has. `sendingNow`: there was a connection when it was kept (only a file had failed to go), so it is being sent at
 * once, and the page goes to the post when it is published.
 */
export function OutboxReceipt({ id, sendingNow }: { id: string; sendingNow: boolean }) {
  const t = useT();
  const items = useOutbox();
  const online = useOnline();
  const router = useRouter();
  const item = items?.find((candidate) => candidate.id === id) ?? null;
  const published = item?.state === "sent" ? item.postUrl : null;
  useEffect(() => {
    if (sendingNow && published) router.push(published);
  }, [sendingNow, published, router]);

  return (
    <div className="mt-4 max-w-2xl rounded-2xl bg-surface p-4" role="status" data-outbox-receipt={item?.state ?? "waiting"}>
      {published ? (
        <>
          <h2 className="font-display text-2xl">{t("Published")}</h2>
          <p className="mt-2">{t("Your report has been published, and is no longer kept on this device.")}</p>
          <Link href={published} className="button button-primary mt-3">{t("See it")}</Link>
        </>
      ) : item?.state === "needs-you" ? (
        <>
          <h2 className="font-display text-2xl">{t("Not published yet")}</h2>
          <p className="mt-2 text-danger">{item.problem}</p>
          <p className="mt-2">{t("It is still saved on this device.")}</p>
          <Link href="/outbox" className="button mt-3">{t("See what is on this device")}</Link>
        </>
      ) : items !== null && !item ? (
        <p>{t("This report is no longer on this device.")}</p>
      ) : (
        <>
          <h2 className="font-display text-2xl">{online && sendingNow ? t("Publishing…") : t("Saved on this device")}</h2>
          <p className="mt-2">
            {online
              ? t("Your report is saved on this device and is being sent now.")
              : t("There is no connection, so your report is saved on this device with its files. It will be published by itself as soon as WePeop is open and there is a connection.")}
          </p>
          {online ? null : <p className="mt-2 text-sm text-ink-soft">{t("You can leave this page open, or close WePeop: it is sent the next time you open it with a connection. Nothing sends it while WePeop is closed.")}</p>}
        </>
      )}
    </div>
  );
}

/** How often waiting posts are tried while a page is open (as well as at once when the connection returns). */
const EVERY_MS = 20_000;

export function OutboxRunner({ viewerId }: { viewerId: string | null }) {
  const t = useT();
  const items = useOutbox();
  const router = useRouter();

  // The "You're offline" page cannot ask the site who is signed in: it reads it from here, so that what is written
  // there is kept under that person's name. Signing out removes it.
  useEffect(() => {
    try {
      if (viewerId) localStorage.setItem(OUTBOX_OWNER_KEY, viewerId);
      else localStorage.removeItem(OUTBOX_OWNER_KEY);
    } catch {
      /* storage turned off: what is written offline is kept with no name on it */
    }
  }, [viewerId]);

  useEffect(() => {
    if (!viewerId) return;
    // (in the app only: the website is for looking around, and sends nothing)
    const run = () => {
      if (document.documentElement.dataset.app !== "1") return;
      void runOutbox(viewerId);
      // (and what was tapped or written with no connection: likes, "I saw this too", follows; messages, after which the
      // conversation is drawn again)
      void sendTaps(viewerId);
      void sendPendingMessages(viewerId).then((sent) => sent && router.refresh());
    };
    const whenSeen = () => document.visibilityState === "visible" && run();
    run();
    window.addEventListener("online", run);
    window.addEventListener(OUTBOX_KICK, run);
    document.addEventListener("visibilitychange", whenSeen);
    const timer = setInterval(run, EVERY_MS);
    return () => {
      window.removeEventListener("online", run);
      window.removeEventListener(OUTBOX_KICK, run);
      document.removeEventListener("visibilitychange", whenSeen);
      clearInterval(timer);
    };
  }, [viewerId, router]);

  const online = useOnline();
  const notice = items ? noticeFor(countsFor(items, viewerId), viewerId !== null, online) : null;
  if (!notice) return null;
  return (
    <p role="status" data-outbox-notice className="hidden border-b border-rule-strong bg-raised px-4 py-2 text-center text-sm app:block">
      {notice}{" "}
      <Link href="/outbox" className="link font-semibold">{t("See the outbox")}</Link>
    </p>
  );
}

const WHEN = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const subscribeSending = (changed: () => void) => {
  window.addEventListener(SENDING_CHANGED, changed);
  return () => window.removeEventListener(SENDING_CHANGED, changed);
};
/** Its state as the apps people know say it (the owner, 7 November 2026): Waiting, Sending, Sent, Failed · Tap to retry. */
const SAID: Record<Status, string> = { waiting: "Waiting", sending: "Sending", sent: "Sent", failed: "Failed", downloading: "", downloaded: "" };

function Row({ item, signedIn }: { item: OutboxItem; signedIn: boolean }) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  const sending = useSyncExternalStore(subscribeSending, () => sendingNow() === item.id, () => false);
  const shown: Status = item.state === "sent" ? "sent" : item.state === "needs-you" ? "failed" : sending ? "sending" : "waiting";
  const [problem, setProblem] = useState<string | null>(null);

  const tryNow = useCallback(async () => {
    setProblem(null);
    const current = await getItem(item.id);
    if (!current) return;
    await putItem({ ...current, state: "waiting", problem: null, attempts: 0, nextTryAt: 0 });
    if (navigator.onLine === false) setProblem(t("There is no connection just now. It will be sent when there is."));
    kickOutbox();
  }, [item.id, t]);

  const status =
    item.state === "sent" ? t("Published.")
    : item.kind === "draft" && item.draft?.clip ? t("Kept from the camera. Open it to post it.")
    : item.kind === "draft" && item.draft?.editor ? t("Kept as you wrote it in the editor. Open it to finish it.")
    : item.kind === "draft" ? t("Written offline. Open it to check it over, blur any faces, mark its claims and publish it.")
    : item.state === "needs-you" ? `${t("Not published.")} ${item.problem ?? t("The site would not take it.")}`
    : !signedIn ? t("Waiting. Sign in to publish it.")
    : item.files.some((file) => file.uploadedId && !file.ready) ? t("The site is blurring the faces in its video. It is published as soon as that is done.")
    : t("Waiting for a connection. It is published by itself as soon as there is one.");

  return (
    <li className="rounded-2xl bg-surface p-4" data-outbox-item={item.state === "sent" ? "sent" : item.kind === "draft" ? "draft" : item.state}>
      <h2 className="font-display text-xl">{titleOf(item)}</h2>
      {item.kind === "post" ? (
        <p className={`mt-1 flex items-center gap-1.5 text-sm font-semibold ${shown === "failed" ? "text-[color:var(--danger)]" : shown === "sent" ? "text-[color:var(--brand)]" : "text-ink-soft"}`} data-outbox-state={shown}>
          <StatusIcon status={shown} />
          {t(SAID[shown])}
          {shown === "failed" && signedIn ? (
            <>
              {" · "}
              <button type="button" className="underline" onClick={() => void tryNow()}>{t("Tap to retry")}</button>
            </>
          ) : null}
        </p>
      ) : null}
      <p className="mt-1 text-sm text-ink-soft">
        {item.state === "sent" ? t("Published {when}", { when: WHEN.format(item.sentAt ?? item.createdAt) }) : t("Written {when}, {files}", { when: WHEN.format(item.createdAt), files: item.files.length === 0 ? t("no files") : item.files.length === 1 ? t("1 file") : t("{count} files", { count: item.files.length }) })}
      </p>
      <p className={`mt-2 text-sm ${item.state === "needs-you" ? "text-danger" : ""}`}>{status}</p>
      {problem ? <p role="status" className="mt-2 text-sm">{problem}</p> : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {item.state === "sent" && item.postUrl ? <Link href={item.postUrl} className="button button-small">{t("See it")}</Link> : null}
        {item.state !== "sent" && item.kind === "draft" && signedIn ? <Link href={editHref(item)} className="button button-small button-primary">{t("Finish and publish")}</Link> : null}
        {item.kind === "post" && item.state !== "sent" && signedIn ? (
          <>
            <button type="button" className="button button-small" onClick={() => void tryNow()}>{item.state === "needs-you" ? t("Try again") : t("Send now")}</button>
            <Link href={editHref(item)} className="button button-small">{t("Open in the editor")}</Link>
          </>
        ) : null}
        {item.state === "sent" ? (
          <button type="button" className="button button-small" onClick={() => void removeItem(item.id)}>{t("Clear this line")}</button>
        ) : asking ? (
          <>
            <span className="text-sm">{t("Delete it from this device? It has not been published, and it cannot be brought back.")}</span>
            <button type="button" className="button button-small" onClick={() => void removeItem(item.id)}>{t("Yes, delete it")}</button>
            <button type="button" className="button button-small" onClick={() => setAsking(false)}>{t("Keep it")}</button>
          </>
        ) : (
          <button type="button" className="button button-small" onClick={() => setAsking(true)}>{t("Delete")}</button>
        )}
      </div>
    </li>
  );
}

export function OutboxList({ viewerId }: { viewerId: string | null }) {
  const t = useT();
  const items = useOutbox();
  if (items === null) return <p className="mt-4 text-ink-soft">{t("Looking on this device…")}</p>;
  const own = items.filter((item) => mine(item, viewerId));
  if (own.length === 0) return <p className="mt-4" data-outbox-empty>{t("Nothing is waiting on this device.")}</p>;
  return (
    <ul className="mt-4 space-y-3">
      {[...own].reverse().map((item) => (
        <Row key={item.id} item={item} signedIn={viewerId !== null} />
      ))}
    </ul>
  );
}
