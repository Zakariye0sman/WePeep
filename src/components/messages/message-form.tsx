"use client";

// Writing a message. Enter sends it; Shift+Enter makes a new line. What was typed is cleared once it has been sent.
import { useActionState, useEffect, useRef } from "react";

import { sendMessageAction, type ActionResult } from "@/app/actions";
import { MESSAGE_MAX } from "@/lib/message-limits";

export function MessageForm({ conversationId, to, share, autoFocus = false }: { conversationId?: string; to?: string; share?: { url?: string; title?: string; source?: string; postId?: string }; autoFocus?: boolean }) {
  const [state, run, pending] = useActionState<ActionResult, FormData>(sendMessageAction, {});
  const form = useRef<HTMLFormElement>(null);
  const sent = useRef(false);
  useEffect(() => {
    if (!pending && sent.current && !state.error) form.current?.reset();
    if (!pending) sent.current = false;
  }, [pending, state]);

  return (
    <form
      ref={form}
      action={(data) => {
        sent.current = true;
        run(data);
      }}
      className="space-y-2"
    >
      {conversationId ? <input type="hidden" name="conversationId" value={conversationId} /> : null}
      {to ? <input type="hidden" name="to" value={to} /> : null}
      {share?.url ? <input type="hidden" name="shareUrl" value={share.url} /> : null}
      {share?.title ? <input type="hidden" name="shareTitle" value={share.title} /> : null}
      {share?.source ? <input type="hidden" name="shareSource" value={share.source} /> : null}
      {share?.postId ? <input type="hidden" name="sharePostId" value={share.postId} /> : null}
      <label htmlFor="message-body" className="sr-only">Message</label>
      <textarea
        id="message-body"
        name="body"
        rows={2}
        maxLength={MESSAGE_MAX}
        required={!share}
        autoFocus={autoFocus}
        placeholder={share ? "Add a note (optional)" : "Write a message"}
        className="field"
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
      {state.error ? <p role="alert" className="error">{state.error}</p> : null}
      <button type="submit" className="button button-primary" disabled={pending}>{pending ? "Sending…" : "Send"}</button>
    </form>
  );
}
