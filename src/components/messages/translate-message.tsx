"use client";

// "Translate" under a message from someone else (the owner, 6 November 2026, as WhatsApp, Instagram and Telegram have
// it): tapped, that one message's words go to the AI and come back in the language of the reader's device
// (lib/posts/translation.ts translateMessage), shown under it and said to be the AI's. Nothing is kept, and nothing goes
// to the AI unless it is tapped.
import { useState } from "react";

import { languageName } from "@/lib/posts/translation-rules";

type Shown = { from: string | null; to: string; text: string };

export function TranslateMessage({ messageId }: { messageId: string }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function translate() {
    if (shown) return setOpen((now) => !now);
    setBusy(true);
    setNote(null);
    try {
      const to = navigator.language || "en";
      const answer = await fetch(`/api/messages/${encodeURIComponent(messageId)}/translation?to=${encodeURIComponent(to)}`, { cache: "no-store" });
      const data = (await answer.json().catch(() => null)) as (Shown & { same?: boolean; error?: string }) | null;
      if (!answer.ok || !data || data.error) throw new Error(data?.error ?? "The translation could not be made just now. Please try again in a moment.");
      if (data.same) return setNote(`It is in ${languageName(data.to)} already.`);
      setShown(data);
      setOpen(true);
    } catch (error) {
      setNote((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="underline hover:no-underline" onClick={() => void translate()} disabled={busy} aria-expanded={open} data-acts data-online-only="Translating needs a connection.">
        {busy ? "Translating…" : open ? "Hide the translation" : "Translate"}
      </button>
      {open && shown ? (
        <span lang={shown.to} className="block basis-full whitespace-pre-wrap break-words text-left text-sm text-ink" data-message-translation>
          <span className="block text-xs text-ink-soft">{shown.from ? `Translated from ${languageName(shown.from)} by AI` : "Translated by AI"}</span>
          {shown.text}
        </span>
      ) : null}
      {note ? <span role="status" className="block basis-full text-left">{note}</span> : null}
    </>
  );
}
