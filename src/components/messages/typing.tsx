"use client";

// "Ana is typing…" (the owner's list, 15 October 2026: "a typing indicator"; lib/messages/index.ts, `signalTyping`). Someone
// writing in the conversation tells the others, every few seconds while they type; the line shows while that keeps
// coming and goes a few seconds after it stops. Only between people who both show when they are active.
import { useEffect, useRef, useState } from "react";

/** Heard from the live connection (components/shell/live-updates.tsx). */
export const TYPING = "prosophic:typing";
/** How often the page says its person is typing, and how long the line stays after the last word of it. */
export const TYPING_EVERY_MS = 3000;
const SHOWN_MS = 6000;

/** Says, now and then, that this person is typing in a conversation. */
export function useTypingSignal(conversationId: string | undefined) {
  const last = useRef(0);
  return () => {
    if (!conversationId) return;
    const now = Date.now();
    if (now - last.current < TYPING_EVERY_MS) return;
    last.current = now;
    void fetch(`/api/messages/${encodeURIComponent(conversationId)}/typing`, { method: "POST" }).catch(() => undefined);
  };
}

export function TypingLine({ conversationId, names }: { conversationId: string; names: Record<string, string> }) {
  const [typing, setTyping] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const heard = (event: Event) => {
      const said = (event as CustomEvent<{ conversationId?: string; userId?: string }>).detail;
      if (said?.conversationId !== conversationId || !said.userId || !names[said.userId]) return;
      setTyping((before) => ({ ...before, [said.userId as string]: Date.now() }));
      setNow(Date.now());
    };
    window.addEventListener(TYPING, heard);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.removeEventListener(TYPING, heard);
      clearInterval(tick);
    };
  }, [conversationId, names]);

  const who = Object.entries(typing).filter(([, at]) => now - at < SHOWN_MS).map(([id]) => names[id]);
  return (
    <p className="h-5 text-sm italic text-ink-soft" aria-live="polite" data-typing>
      {who.length === 0 ? "" : who.length === 1 ? `${who[0]} is typing…` : who.length === 2 ? `${who[0]} and ${who[1]} are typing…` : "Several people are typing…"}
    </p>
  );
}
