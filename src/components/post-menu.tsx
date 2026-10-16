"use client";

// A post's menu (the owner, 15 October 2026: "long-press menus", as other apps have): the "…" beside Save and Share on
// a card, or a finger held on the card in the app. Save it (or take it out of Saved posts), copy its link, share it to
// another app, send it in a message; someone else's post: mute its author, report it; one's own: change it. The app's:
// the website, for looking around, has Share alone (data-acts).
//
// A finger held still on the card for half a second opens it, with a firmer tap felt in the hand (components/haptics.ts).
// Not on a picture or a video (they have taps of their own: two like the post, one opens it), nor on a button. The
// phone's own menu for a held link, and choosing the words under the finger, are left out of the app's cards (globals.css,
// [data-hold-menu]) so that only this one opens.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { buzz } from "@/components/haptics";
import { signInFor } from "@/components/heart-burst";
import { mutedNote, setMuted } from "@/components/mute-button";
import { SAVED, savedOut, switchSaved } from "@/components/save-button";
import { copyLink } from "@/components/share-button";
import { toast } from "@/components/toasts";
import { useViewer } from "@/components/viewer";

/** How long a finger is held still before the menu opens, and how far it may wander meanwhile (pixels). */
const HOLD_MS = 500;
const STILL = 10;
/** What a held finger on leaves alone. */
const NOT_FROM = "button, input, textarea, select, video, [data-media], dialog";

const never = () => () => {};
const canShare = () => typeof navigator !== "undefined" && typeof navigator.share === "function";

type Author = { id: string; username: string | null; displayName: string | null };

const ICON = "h-5 w-5 shrink-0";
const SOFT = `${ICON} text-ink-soft`;
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const ROW = "flex h-12 w-full items-center gap-3 rounded-lg px-3 text-left hover:bg-surface";

export function PostMenu({ postId, title, saved: was, author }: { postId: string; title: string; saved: boolean; author: Author }) {
  const viewer = useViewer();
  const router = useRouter();
  const path = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const heading = useId();
  const [saved, setSaved] = useState(was);
  const native = useSyncExternalStore(never, canShare, () => false);
  const own = Boolean(viewer && viewer.id === author.id);
  const who = author.username ? `@${author.username}` : author.displayName || "this person";

  // (saved or taken out somewhere else on the page: the card's own button, or Undo)
  useEffect(() => {
    const heard = (event: Event) => {
      const said = (event as CustomEvent<{ postId: string; saved: boolean }>).detail;
      if (said?.postId === postId) setSaved(said.saved);
    };
    window.addEventListener(SAVED, heard);
    return () => window.removeEventListener(SAVED, heard);
  }, [postId]);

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

  async function save() {
    close();
    const now = await switchSaved(postId);
    if (now === "sign in") return router.push(signInFor());
    if (now === null) return toast({ text: "That could not be saved just now. Please try again." });
    setSaved(now);
    if (now) {
      buzz("tap");
      toast({ text: "Saved. It's in Saved posts, on your You screen." });
    } else savedOut(postId);
  }

  async function copy() {
    close();
    toast({ text: (await copyLink(`/post/${postId}`)) ? "Link copied" : "This phone would not copy the link. Use Share to another app instead." });
  }

  async function shareElsewhere() {
    close();
    try {
      await navigator.share({ title, url: new URL(`/post/${postId}`, window.location.origin).toString() });
    } catch {
      /* the sheet was closed without sharing: nothing to say */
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
        className="flex h-9 w-9 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink"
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
        className="m-auto mb-0 w-full max-w-md rounded-t-2xl border border-rule bg-raised p-0 text-ink backdrop:bg-black/50 sm:mb-auto sm:rounded-2xl"
        data-acts
      >
        {/* (the padding is inside: a tap on the dialog itself is a tap beside it, which closes it) */}
        <div className="p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <h2 id={heading} className="truncate px-3 pb-1 pt-2 text-sm font-semibold text-ink-soft">{title}</h2>
          <ul>
            <li>
              <button type="button" className={ROW} onClick={() => void save()}>
                <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke} fill={saved ? "currentColor" : "none"}><path d="M6 4h12v17l-6-4-6 4z" /></svg>
                {saved ? "Remove from Saved posts" : "Save"}
              </button>
            </li>
            <li>
              <button type="button" className={ROW} onClick={() => void copy()}>
                <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
                Copy link
              </button>
            </li>
            {native ? (
              <li>
                <button type="button" className={ROW} onClick={() => void shareElsewhere()}>
                  <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke}><path d="M12 15V3M7.5 7.5L12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></svg>
                  Share to another app
                </button>
              </li>
            ) : null}
            <li>
              <Link href={`/new?quote=${postId}`} className={ROW} onClick={close}>
                <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke}><path d="M7 7h4v4c0 3-1.5 5-4 6M15 7h4v4c0 3-1.5 5-4 6" /></svg>
                Quote
              </Link>
            </li>
            <li>
              <Link href={`/messages/new?post=${postId}`} className={ROW} onClick={close}>
                <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke}><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>
                Send in a message
              </Link>
            </li>
            {own ? (
              <li>
                <Link href={`/post/${postId}/edit`} className={ROW} onClick={close}>
                  <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke}><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" /></svg>
                  Edit
                </Link>
              </li>
            ) : (
              <>
                {viewer ? (
                  <li>
                    <button type="button" className={ROW} onClick={() => void mute()}>
                      <svg viewBox="0 0 24 24" className={SOFT} aria-hidden="true" {...stroke}><path d="M11 5 6 9H3v6h3l5 4zM16 9l5 6M21 9l-5 6" /></svg>
                      Mute {who}
                    </button>
                  </li>
                ) : null}
                <li>
                  <Link href={`/post/${postId}?report=1#report`} className={`${ROW} text-danger`} onClick={close}>
                    <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" {...stroke}><path d="M5 21V4h11l-1.5 4L16 12H5" /></svg>
                    Report this post
                  </Link>
                </li>
              </>
            )}
            <li className="mt-1 border-t border-rule pt-1">
              <button type="button" className={`${ROW} justify-center font-semibold`} onClick={close}>
                Cancel
              </button>
            </li>
          </ul>
        </div>
      </dialog>
    </>
  );
}
