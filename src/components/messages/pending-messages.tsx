"use client";

// The messages written here with no connection (lib/messages/pending.ts), at the foot of their conversation, as the
// person's own: with a clock while they wait, the clock's hand turning as they go, and a red "!" with "Tap to retry" if
// the site would not take one. Once sent they are the conversation's own messages (the page is drawn again by the outbox's
// runner, which sends them: components/composer/outbox.tsx).
import { useT } from "@/components/shell/language";
import { useMemo, useSyncExternalStore } from "react";

import { StatusIcon } from "@/components/shell/status-icon";
import { dropMessage, onPendingChange, retryMessage, type PendingMessage } from "@/lib/messages/pending";
import { PENDING_MESSAGES_KEY } from "@/lib/site";

/** What is kept, as it is stored: a text React can compare. */
function stored(): string {
  try {
    return localStorage.getItem(PENDING_MESSAGES_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

export function PendingMessages({ conversationId }: { conversationId: string }) {
  const t = useT();
  const text = useSyncExternalStore(onPendingChange, stored, () => "[]");
  const list = useMemo(() => {
    try {
      return (JSON.parse(text) as PendingMessage[]).filter((one) => one.conversationId === conversationId);
    } catch {
      return [];
    }
  }, [text, conversationId]);
  if (!list.length) return null;
  return (
    <ol className="mt-1 space-y-1" aria-label={t("Waiting to send")} data-pending-messages>
      {list.map((message) => (
        <li key={message.id} className="flex flex-col items-end">
          <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-[color:var(--brand)] px-3 py-2 text-white opacity-80">{message.body}</p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-soft">
            <StatusIcon status={message.state === "failed" ? "failed" : message.state === "sending" ? "sending" : "waiting"} className="h-3.5 w-3.5" />
            {message.state === "failed" ? (
              <>
                <span className="text-[color:var(--danger)]">{message.problem ?? t("Not sent.")}</span>
                <button type="button" className="font-semibold underline" onClick={() => retryMessage(message.id)}>{t("Tap to retry")}</button>
                <button type="button" className="underline" onClick={() => dropMessage(message.id)}>{t("Delete")}</button>
              </>
            ) : message.state === "sending" ? t("Sending") : t("Waiting to send")}
          </p>
        </li>
      ))}
    </ol>
  );
}
