"use client";

// Follow a person, a place or a hashtag. A plain form: it works without JavaScript. Stopping following can be taken back at once
// ("Undo", components/shell/toasts.tsx): the same form, sent again, follows again.
import { useSyncExternalStore, type FormEvent } from "react";

import { followAction } from "@/app/actions";
import { toast } from "@/components/shell/toasts";
import { useT } from "@/components/shell/language";
import { useViewer } from "@/components/shell/signed-in";
import { StatusIcon } from "@/components/shell/status-icon";
import { onTapsChange, queueTap, retryTap, tapOn } from "@/lib/outbox/taps";

/** `back`: a person who follows the reader, followed back ("Follow back", as Instagram and TikTok say it). */
export function FollowButton({ kind, id, following, back = false, returnTo, what }: { kind: "user" | "place" | "tag"; id: string; following: boolean; back?: boolean; returnTo: string; what: string }) {
  const t = useT();
  const viewer = useViewer();
  // (a follow tapped with no connection: shown as wanted, with a clock, until it is sent; a red "!" if it was refused)
  const waiting = useSyncExternalStore(onTapsChange, () => {
    const tap = tapOn("follow", id);
    return tap ? `${tap.state} ${tap.want}` : "";
  }, () => "");
  const [state, wanted] = waiting.split(" ");
  const now = waiting ? wanted === "true" : following;
  function offerUndo(event: FormEvent<HTMLFormElement>) {
    if (navigator.onLine === false && viewer) {
      event.preventDefault();
      queueTap({ owner: viewer.id, kind: "follow", target: id, follows: kind, want: !now });
      return;
    }
    if (!following) return;
    const again = new FormData(event.currentTarget);
    toast({ text: `You stopped following ${what}`, undo: () => followAction(again) });
  }
  return (
    <form action={followAction} onSubmit={offerUndo} data-acts>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <button type="submit" className={`button button-small ${now ? "" : "button-primary"}`} aria-pressed={now} aria-label={`${t(now ? "Stop following" : back ? "Follow back" : "Follow")} ${what}`}>
        {t(now ? "Following" : back ? "Follow back" : "Follow")}
        {/* (tapped with no connection: a clock until it is sent, a red "!" if it was refused) */}
        {state === "waiting" ? <StatusIcon status="waiting" className="h-3.5 w-3.5" /> : state === "failed" ? <StatusIcon status="failed" className="h-3.5 w-3.5" /> : null}
      </button>
      {state === "failed" ? (
        <button type="button" className="ml-2 text-xs font-semibold text-[color:var(--danger)] underline" onClick={() => { const tap = tapOn("follow", id); if (tap) retryTap(tap.id); }}>
          Tap to retry
        </button>
      ) : null}
    </form>
  );
}
