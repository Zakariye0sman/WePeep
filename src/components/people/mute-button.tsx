"use client";

// Mute someone (lib/moderation/mutes.ts): what they post and repost stays out of your feeds and clips, and they notify you of
// nothing; they are not told. A plain form: it works without JavaScript. Muting can be taken back at once ("Undo",
// components/shell/toasts.tsx).
import { muteAction } from "@/app/actions";
import { toast } from "@/components/shell/toasts";

/** Mutes or unmutes someone from code (a post's menu): the same server function as the form. */
export async function setMuted(userId: string, mute: boolean, returnTo: string): Promise<void> {
  const form = new FormData();
  form.set("userId", userId);
  form.set("mute", mute ? "yes" : "no");
  form.set("returnTo", returnTo);
  await muteAction(form);
}

/** Says someone was muted, with the way to take it back. */
export function mutedNote(userId: string, who: string, returnTo: string): void {
  toast({ text: `${who} is muted. You won't see their posts.`, undo: () => setMuted(userId, false, returnTo) });
}

export function MuteButton({ userId, muted, returnTo, who }: { userId: string; muted: boolean; returnTo: string; who: string }) {
  function offerUndo() {
    if (!muted) mutedNote(userId, who, returnTo);
  }
  return (
    <form action={muteAction} onSubmit={offerUndo} data-acts>
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="mute" value={muted ? "no" : "yes"} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <button type="submit" className="button button-small button-quiet" aria-pressed={muted}>{muted ? "Unmute" : "Mute"}</button>
    </form>
  );
}
