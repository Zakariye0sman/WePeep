"use client";

// Follow a person, a place or a hashtag. A plain form: it works without JavaScript. Stopping following can be taken back at once
// ("Undo", components/shell/toasts.tsx): the same form, sent again, follows again.
import type { FormEvent } from "react";

import { followAction } from "@/app/actions";
import { toast } from "@/components/shell/toasts";
import { useT } from "@/components/shell/language";

/** `back`: a person who follows the reader, followed back ("Follow back", as Instagram and TikTok say it). */
export function FollowButton({ kind, id, following, back = false, returnTo, what }: { kind: "user" | "place" | "tag"; id: string; following: boolean; back?: boolean; returnTo: string; what: string }) {
  const t = useT();
  function offerUndo(event: FormEvent<HTMLFormElement>) {
    if (!following) return;
    const again = new FormData(event.currentTarget);
    toast({ text: `You stopped following ${what}`, undo: () => followAction(again) });
  }
  return (
    <form action={followAction} onSubmit={offerUndo} data-acts>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <button type="submit" className={`button button-small ${following ? "" : "button-primary"}`} aria-pressed={following} aria-label={`${t(following ? "Stop following" : back ? "Follow back" : "Follow")} ${what}`}>
        {t(following ? "Following" : back ? "Follow back" : "Follow")}
      </button>
    </form>
  );
}
