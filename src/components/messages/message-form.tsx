"use client";

// Writing a message. Enter sends it; Shift+Enter makes a new line. A photo can go with it: it is uploaded first (and
// stripped of its hidden details, like any upload), and only the people in the conversation can see it. What was typed
// is cleared once it has been sent.
import { useActionState, useEffect, useRef, useState } from "react";

import { sendMessageAction, type ActionResult } from "@/app/actions";
import { uploadFile } from "@/components/composer/upload";
import { MESSAGE_MAX } from "@/lib/message-limits";

type Photo = { id: string; name: string; preview: string };

export function MessageForm({ conversationId, to, share, autoFocus = false }: { conversationId?: string; to?: string; share?: { url?: string; title?: string; source?: string; postId?: string }; autoFocus?: boolean }) {
  const [state, run, pending] = useActionState<ActionResult, FormData>(sendMessageAction, {});
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const sent = useRef(false);

  useEffect(() => {
    if (!pending && sent.current && !state.error) {
      form.current?.reset();
      setPhoto((current) => {
        if (current) URL.revokeObjectURL(current.preview);
        return null;
      });
    }
    if (!pending) sent.current = false;
  }, [pending, state]);

  async function choose(file: File) {
    setProblem(null);
    if (!file.type.startsWith("image/")) return setProblem("Only photos can be sent in a message.");
    setUploading(true);
    try {
      const saved = await uploadFile(file, { name: file.name });
      setPhoto({ id: saved.id, name: file.name, preview: URL.createObjectURL(file) });
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setUploading(false);
    }
  }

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
      {photo ? <input type="hidden" name="mediaId" value={photo.id} /> : null}
      {photo ? (
        <div className="flex items-center gap-3 rounded-lg border border-rule bg-raised p-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- a preview of the photo on this device */}
          <img src={photo.preview} alt="" className="h-16 w-16 rounded object-cover" />
          <span className="min-w-0 flex-1 truncate text-sm">{photo.name}</span>
          <button type="button" className="link text-sm" onClick={() => setPhoto(null)}>Remove</button>
        </div>
      ) : null}
      <label htmlFor="message-body" className="sr-only">Message</label>
      <textarea
        id="message-body"
        name="body"
        rows={2}
        maxLength={MESSAGE_MAX}
        required={!share && !photo}
        autoFocus={autoFocus}
        placeholder={share || photo ? "Add a note (optional)" : "Write a message"}
        className="field"
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
      {problem ? <p role="alert" className="error">{problem}</p> : null}
      {state.error ? <p role="alert" className="error">{state.error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="button button-primary" disabled={pending || uploading}>{pending ? "Sending…" : "Send"}</button>
        <button type="button" className="button" onClick={() => picker.current?.click()} disabled={uploading || Boolean(photo)}>
          {uploading ? "Uploading…" : "Add a photo"}
        </button>
        <input
          ref={picker}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void choose(file);
          }}
        />
      </div>
    </form>
  );
}
