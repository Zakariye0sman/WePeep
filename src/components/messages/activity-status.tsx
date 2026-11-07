"use client";

// Beside the Inbox's title: how a person's activity status looks to others (the owner, 22 October 2026: "how you want
// your social status to look ... if you want your activity status to be visible to others who you are friends with").
// A green dot when the people they message can see when they are active, a grey one when nobody can. Tapped, a small
// window with the two choices. It is the same choice as Settings' "Show people I talk with when I was last here"
// (User.showActive), and works the same way both ways: hidden, they do not see anyone else's either.
import { useT } from "@/components/shell/language";
import { useId, useRef } from "react";

import { activityStatusAction } from "@/app/actions";

const GREEN = "bg-[#22c55e]";

export function ActivityStatus({ on }: { on: boolean }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const choice = (show: boolean, title: string, detail: string) => (
    <form action={activityStatusAction} onSubmit={() => dialog.current?.close()}>
      <input type="hidden" name="show" value={show ? "yes" : "no"} />
      <button type="submit" aria-pressed={on === show} className={`flex w-full items-start gap-3 rounded-xl border-2 p-3 text-left ${on === show ? "border-brand" : "border-rule hover:bg-surface"}`}>
        <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${show ? GREEN : "bg-ink-soft/50"}`} aria-hidden="true" />
        <span>
          <span className="block font-semibold">{title}</span>
          <span className="block text-sm text-ink-soft">{detail}</span>
        </span>
      </button>
    </form>
  );
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="flex items-center gap-1.5 rounded-full border border-rule px-2.5 py-1 text-xs font-semibold text-ink-soft hover:bg-surface"
        aria-haspopup="dialog"
        aria-label={on ? t("Your activity status: shown to friends. Change it") : t("Your activity status: hidden. Change it")}
      >
        <span className={`h-2.5 w-2.5 rounded-full ${on ? GREEN : "bg-ink-soft/50"}`} aria-hidden="true" />
        {on ? t("Active") : t("Hidden")}
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={heading}
        onClick={(event) => event.target === dialog.current && dialog.current?.close()}
        className="m-auto mb-0 w-full max-w-md rounded-t-2xl bg-raised/90 p-0 text-ink shadow-2xl backdrop-blur-xl backdrop:bg-black/50 sm:mb-auto sm:rounded-2xl"
      >
        <div className="space-y-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <h2 id={heading} className="font-semibold">{t("Your activity status")}</h2>
          {choice(true, t("Show it to friends"), t("The people you message see a green dot when you are here, and when you were last here."))}
          {choice(false, t("Hide it"), t("Nobody sees when you are active, and you do not see when they are."))}
          <button type="button" className="button w-full" onClick={() => dialog.current?.close()}>{t("Cancel")}</button>
        </div>
      </dialog>
    </>
  );
}
