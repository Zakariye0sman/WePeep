"use client";

// A post's menu (the owner, 15 October 2026: "long-press menus", as other apps have): the "…" beside Save and Share on
// a card, or a finger held on the card in the app. What the card does not already show (22 October 2026: each thing
// once, so Save and the Share sheet's ways are not here again): quote it; someone else's post: mute its author, report
// it; one's own: change it. The app's: the website, for looking around, has Share alone (data-acts). On the post's own
// page (`onItsPage`) it stands in for a row of buttons under the post, with a little more in it.
//
// A finger held still on the card for half a second opens it, with a firmer tap felt in the hand (components/shell/haptics.ts).
// Not on a picture or a video (they have taps of their own: two like the post, one opens it), nor on a button. The
// phone's own menu for a held link, and choosing the words under the finger, are left out of the app's cards (globals.css,
// [data-hold-menu]) so that only this one opens.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { mutePostAction, notInterestedAction } from "@/app/actions";
import { whyShownAction } from "@/app/feed-actions";
import type { WhyFeed } from "@/lib/posts/why";
import { buzz } from "@/components/shell/haptics";
import { mutedNote, setMuted } from "@/components/people/mute-button";
import { saveCopy } from "@/components/posts/save-copy";
import { toast } from "@/components/shell/toasts";
import { useViewer } from "@/components/shell/signed-in";
import { useT } from "@/components/shell/language";

/** How long a finger is held still before the menu opens, and how far it may wander meanwhile (pixels). */
const HOLD_MS = 500;
const STILL = 10;
/** What a held finger on leaves alone. */
const NOT_FROM = "button, input, textarea, select, video, [data-media], dialog";

type Author = { id: string; username: string | null; displayName: string | null; allowCopies?: boolean };

const ICON = "h-5 w-5 shrink-0";
const SOFT = `${ICON} text-ink-soft`;
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const ROW = "flex h-12 w-full items-center gap-3 rounded-lg px-3 text-left hover:bg-surface";

/** What can be done from a post's own page alone. (Its author changes it under "Manage post" there, so Edit is not here.) */
type OnItsPage = { privately: string | null; answer: boolean; complaint: boolean; muted?: boolean };

/** `feed`: the feed the post is shown in (Home's, Discover's list), which "Why am I seeing this?" answers for. */
export function PostMenu({ postId, title, author, reply = false, footage = false, onItsPage, feed }: { postId: string; title: string; author: Author; reply?: boolean; footage?: boolean; onItsPage?: OnItsPage; feed?: WhyFeed }) {
  const viewer = useViewer();
  const t = useT();
  const path = usePathname();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const heading = useId();
  // ("Why am I seeing this?": the reasons, once asked for, in a sheet of their own)
  const [why, setWhy] = useState<string[] | null>(null);
  const whySheet = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (why && whySheet.current && !whySheet.current.open) whySheet.current.showModal();
  }, [why]);
  const own = Boolean(viewer && viewer.id === author.id);
  const who = author.username ? `@${author.username}` : author.displayName || "this person";

  // a finger held still on the card (the app only)
  useEffect(() => {
    const card = more.current?.closest<HTMLElement>("[data-hold-menu]");
    if (!card) return;
    let held: { id: number; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;
    let openedAt = 0;
    const show = () => {
      if (dialog.current && !dialog.current.open) dialog.current.showModal();
    };
    const letGo = () => {
      if (held) clearTimeout(held.timer);
      held = null;
    };
    const down = (event: PointerEvent) => {
      if (event.pointerType !== "touch" || document.documentElement.dataset.app !== "1") return;
      if ((event.target as Element | null)?.closest(NOT_FROM)) return;
      letGo();
      held = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        timer: setTimeout(() => {
          held = null;
          openedAt = Date.now();
          buzz("firm");
          show();
        }, HOLD_MS),
      };
    };
    const moved = (event: PointerEvent) => {
      if (held && held.id === event.pointerId && Math.hypot(event.clientX - held.x, event.clientY - held.y) > STILL) letGo();
    };
    // (the finger lifting after the menu opened is not a tap on the link under it)
    const clicked = (event: MouseEvent) => {
      if (Date.now() - openedAt < 800) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    // (the phone's own menu for a held link, or a computer's right click: this menu instead, in the app)
    const asked = (event: MouseEvent) => {
      if (document.documentElement.dataset.app !== "1" || (event.target as Element | null)?.closest(NOT_FROM)) return;
      event.preventDefault();
      if (Date.now() - openedAt > 800) show();
    };
    card.addEventListener("pointerdown", down);
    card.addEventListener("pointermove", moved);
    card.addEventListener("pointerup", letGo);
    card.addEventListener("pointercancel", letGo);
    card.addEventListener("click", clicked, true);
    card.addEventListener("contextmenu", asked);
    window.addEventListener("scroll", letGo, { passive: true });
    return () => {
      letGo();
      card.removeEventListener("pointerdown", down);
      card.removeEventListener("pointermove", moved);
      card.removeEventListener("pointerup", letGo);
      card.removeEventListener("pointercancel", letGo);
      card.removeEventListener("click", clicked, true);
      card.removeEventListener("contextmenu", asked);
      window.removeEventListener("scroll", letGo);
    };
  }, []);

  function close() {
    dialog.current?.close();
  }

  /** Why it is in this feed (lib/posts/why.ts), in a sheet of its own. */
  async function explain() {
    close();
    if (!feed) return;
    try {
      setWhy(await whyShownAction(postId, feed));
    } catch {
      toast({ text: "That could not be looked up just now." });
    }
  }

  /** Left out of their feeds from now on (lib/posts/not-interested.ts). Only they know. */
  /** Notifications for it, and its thread, off or on again (lib/notifications/post-mutes.ts). */
  async function quiet(off: boolean) {
    close();
    try {
      await mutePostAction(postId, off);
      toast({ text: off ? "You will not be told about this post any more" : "You will be told about this post again" });
      router.refresh();
    } catch {
      toast({ text: "That could not be done just now. Please try again." });
    }
  }
  async function notInterested() {
    close();
    try {
      await notInterestedAction(postId);
      toast({ text: "You will not see this post again" });
      router.refresh();
    } catch {
      toast({ text: "That could not be done just now. Please try again." });
    }
  }

  async function mute() {
    close();
    try {
      await setMuted(author.id, true, path);
      mutedNote(author.id, who, path);
    } catch {
      toast({ text: `${who} could not be muted just now. Please try again.` });
    }
  }

  return (
    <>
      <button
        ref={more}
        type="button"
        className="flex h-11 w-11 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink"
        onClick={() => dialog.current?.showModal()}
        aria-label="More"
        aria-haspopup="dialog"
        title="More"
        data-acts
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="currentColor">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={heading}
        onClick={(event) => event.target === dialog.current && close()}
        className="m-auto mb-0 w-full max-w-md rounded-t-2xl bg-raised/90 p-0 text-ink shadow-2xl backdrop-blur-xl backdrop:bg-black/50 sm:mb-auto sm:rounded-2xl"
        data-acts
      >
        {/* (the padding is inside: a tap on the dialog itself is a tap beside it, which closes it) */}
        <div className="p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <h2 id={heading} className="truncate px-3 pb-1 pt-2 text-sm font-semibold text-ink-soft">{title}</h2>
          <ul>
            {reply ? null : (
              <li>
                <Link href={`/new?quote=${postId}`} className={ROW} onClick={close}>
                  <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke}><path d="M7 7h4v4c0 3-1.5 5-4 6M15 7h4v4c0 3-1.5 5-4 6" /></svg>
                  {t("Quote")}
                </Link>
              </li>
            )}
            {/* (with who reported it, its label and a link back; the reporter decides: lib/media/credit-copy.tsx) */}
            {viewer && footage && (own || author.allowCopies) ? (
              <li>
                <button type="button" className={ROW} onClick={() => { close(); void saveCopy(postId); }}>
                  <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke}><path d="M12 4v11M7 11l5 5 5-5M5 20h14" /></svg>
                  {t("Save a copy")}
                </button>
              </li>
            ) : null}
            {/* (the spec: "Reply privately option when a public reply might start a pile-on") */}
            {onItsPage?.privately ? (
              <li>
                <Link href={`/messages/new?to=${encodeURIComponent(onItsPage.privately)}`} className={ROW} onClick={close}>
                  <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke}><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>
                  {t("Reply privately")}
                </Link>
              </li>
            ) : null}
            {/* (as X's "Mute this conversation": replies, likes and the rest on it are not told) */}
            {onItsPage && viewer ? (
              <li>
                <button type="button" className={ROW} onClick={() => void quiet(!onItsPage.muted)} data-post-mute>
                  <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke}><path d="M6 16V11a6 6 0 0 1 9.5-4.9M18 11v5l2 2H8M10 20a2 2 0 0 0 4 0M3 3l18 18" /></svg>
                  {t(onItsPage.muted ? "Turn notifications for this post on" : "Turn off notifications for this post")}
                </button>
              </li>
            ) : null}
            {/* (another angle on it, from the camera: it quotes this post and joins its event) */}
            {onItsPage?.answer ? (
              <li>
                <Link href={`/capture?answer=${postId}`} className={ROW} onClick={close}>
                  <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke}><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-2" /></svg>
                  {t("Respond with footage")}
                </Link>
              </li>
            ) : null}
            {/* (which of its feed's reasons it meets, as Facebook, Instagram and TikTok answer it: lib/posts/why.ts) */}
            {feed ? (
              <li>
                <button type="button" className={ROW} onClick={() => void explain()} data-why>
                  <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.1" /></svg>
                  {t("Why am I seeing this?")}
                </button>
              </li>
            ) : null}
            {own ? (
              onItsPage ? null : (
                <li>
                  <Link href={`/post/${postId}/edit`} className={ROW} onClick={close}>
                    <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke}><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" /></svg>
                    {t("Edit")}
                  </Link>
                </li>
              )
            ) : (
              <>
                {viewer ? (
                  <li>
                    <button type="button" className={ROW} onClick={() => void notInterested()}>
                      <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke}><circle cx="12" cy="12" r="9" /><path d="M6 6l12 12" /></svg>
                      {t("Not interested")}
                    </button>
                  </li>
                ) : null}
                {/* (an anonymous post has nobody in particular to mute) */}
                {viewer && author.id ? (
                  <li>
                    <button type="button" className={ROW} onClick={() => void mute()}>
                      <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke}><path d="M11 5 6 9H3v6h3l5 4zM16 9l5 6M21 9l-5 6" /></svg>
                      {t("Mute {who}", { who })}
                    </button>
                  </li>
                ) : null}
                {/* (someone it is about, with or without an account: blur, privacy, a false claim about them, a reply) */}
                {onItsPage?.complaint ? (
                  <li>
                    <Link href={`/post/${postId}/complaint`} className={ROW} onClick={close}>
                      <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.8 2.1c-.8.5-1.3 1-1.3 1.9M12 16.8v.1" /></svg>
                      {t("Is it about you?")}
                    </Link>
                  </li>
                ) : null}
                <li>
                  <Link href={`/post/${postId}?report=1#report`} className={`${ROW} text-danger`} onClick={close}>
                    <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" {...stroke}><path d="M5 21V4h11l-1.5 4L16 12H5" /></svg>
                    {t("Report this post")}
                  </Link>
                </li>
              </>
            )}
            <li className="mt-1 border-t border-rule pt-1">
              <button type="button" className={`${ROW} justify-center font-semibold`} onClick={close}>
                {t("Cancel")}
              </button>
            </li>
          </ul>
        </div>
      </dialog>
      {why ? (
        <dialog
          ref={whySheet}
          aria-labelledby={`${heading}-why`}
          onClose={() => setWhy(null)}
          onClick={(event) => event.target === whySheet.current && whySheet.current?.close()}
          className="m-auto mb-0 w-full max-w-md rounded-t-2xl bg-raised/90 p-0 text-ink shadow-2xl backdrop-blur-xl backdrop:bg-black/50 sm:mb-auto sm:rounded-2xl"
          data-acts
          data-why-sheet
        >
          <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <h2 id={`${heading}-why`} className="text-lg font-semibold">{t("Why you are seeing this")}</h2>
            <ul className="mt-2 space-y-2 text-[0.9375rem]">
              {why.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="mt-3 text-sm">
              <Link href="/help#how-it-works" className="link" onClick={() => whySheet.current?.close()}>{t("How WePeop works")}</Link>
            </p>
            <button type="button" className="button mt-4 w-full" onClick={() => whySheet.current?.close()}>{t("Done")}</button>
          </div>
        </dialog>
      ) : null}
    </>
  );
}
